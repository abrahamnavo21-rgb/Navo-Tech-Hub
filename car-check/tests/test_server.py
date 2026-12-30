import io
import os

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from carcheck import config, db, photos, report, server
from conftest import CAR, HEAD, add, complete, new, picture


def files():
    return len(os.listdir(config.FILES))


def test_accounts(me, app):
    assert TestClient(server.app).post("/api/cars", json=CAR).status_code == 403           # no header
    anyone = TestClient(server.app, headers=HEAD)
    assert anyone.get("/api/cars").status_code == 401
    email = me.get("/api/me").json()["email"]
    assert anyone.post("/api/login", json={"email": email, "password": "wrong password"}).status_code == 401
    assert anyone.post("/api/login", json={"email": email, "password": "long enough"}).status_code == 200
    me.post("/api/logout")
    assert me.get("/api/me").status_code == 401


def test_cars_are_private(me, make):
    car = add(me, new(me), "front")
    pid, other = car["photos"][0]["id"], make()
    at = f"/api/cars/{car['id']}"
    for method, path in (("GET", at), ("DELETE", at), ("GET", f"{at}/photos/{pid}"), ("DELETE", f"{at}/photos/{pid}"), ("GET", f"{at}/report.pdf"), ("POST", f"{at}/inspect")):
        assert other.request(method, path).status_code == 404
    mine = new(other)
    assert other.get(f"/api/cars/{mine['id']}/photos/{pid}").status_code == 404
    assert other.post(f"/api/cars/{mine['id']}/findings", json={"part": "a", "issue": "b", "level": "minor", "photo": pid}).status_code == 409


@pytest.mark.parametrize("wrong", [{"make": " "}, {"year": 1500}, {"mileage": -1}, {"fuel": "water"}, {"price": -5}])
def test_wrong_details(me, wrong):
    assert me.post("/api/cars", json={**CAR, **wrong}).status_code == 422


def test_photos_lose_their_hidden_data(me):
    exif = Image.Exif()
    exif[0x0112], exif[0x010F] = 6, "Phone"         # turned a quarter, with the maker's name
    exif.get_ifd(0x8825)[1] = "N"                   # a place
    c = new(me)
    r = me.post(f"/api/cars/{c['id']}/photos/front", content=picture(4000, 3000, exif=exif)).json()["photos"][0]
    assert r["height"] > r["width"] and r["height"] <= photos.MAX_EDGE
    got = me.get(f"/api/cars/{c['id']}/photos/{r['id']}")
    im = Image.open(io.BytesIO(got.content))
    assert im.size == (r["width"], r["height"]) and not im.getexif()


def test_what_is_not_a_photo(me):
    c = new(me)
    for data in (b"", b"hello", b"%PDF-1.4", picture()[:200], picture(50, 50)):
        assert me.post(f"/api/cars/{c['id']}/photos/front", content=data).status_code == 415
    assert me.post(f"/api/cars/{c['id']}/photos/nose", content=picture()).status_code == 404


@pytest.mark.parametrize("size", [(4000, 3000), (3000, 3000), (8000, 500), (1000, 700)])
def test_photo_size_suits_the_ai(size):
    w, h = photos.fit(*size)
    tiles = [-(-v // 28) for v in (w, h)]
    assert max(tiles) * 28 <= 2000 and tiles[0] * tiles[1] <= 4784 and abs(w / h - size[0] / size[1]) < 0.03 * size[0] / size[1]
    assert size != (1000, 700) or (w, h) == size


def test_replacing_and_deleting_photos_removes_files(me):
    before, c = files(), new(me)
    first = add(me, c, "front")["photos"][0]["id"]
    car = add(me, c, "front", "extra", "extra")
    assert len(car["photos"]) == 3 and first not in [p["id"] for p in car["photos"]] and files() == before + 3
    me.delete(f"/api/cars/{c['id']}/photos/{car['photos'][0]['id']}")
    assert files() == before + 2
    me.delete(f"/api/cars/{c['id']}")
    assert files() == before


def test_too_many_photos(me, monkeypatch):
    monkeypatch.setattr(config, "MAX_PHOTOS", 2)
    before, c = files(), new(me)
    add(me, c, "front", "extra", "front")
    assert me.post(f"/api/cars/{c['id']}/photos/extra", content=picture()).status_code == 400 and files() == before + 2


def test_a_whole_inspection_by_hand(me):
    c = new(me)
    assert c["result"]["kind"] == "incomplete"
    done = complete(me, c)
    assert done["result"]["kind"] == "good" and done["result"]["score"] == 100
    at = f"/api/cars/{c['id']}"
    photo = done["photos"][0]["id"]
    r = me.post(f"{at}/findings", json={"part": "Bumper", "issue": "Cracked", "level": "moderate", "photo": photo}).json()
    item, = r["result"]["items"]
    r = me.put(f"{at}/cost", json={"key": item["key"], "amount": 400}).json()["result"]
    assert (r["kind"], r["score"], r["after_repairs"]) == ("price", 92, 4600)
    fid = r["items"][0]["key"].split(":")[1]
    assert me.put(f"{at}/findings/{fid}", json={"level": "danger"}).json()["result"]["kind"] == "danger"
    assert me.put(f"{at}/findings/{fid}", json={"status": "fixed"}).json()["result"]["kind"] == "good"
    assert me.delete(f"{at}/findings/{fid}").json()["findings"] == []
    assert me.put(f"{at}/cost", json={"key": item["key"], "amount": 1}).status_code == 409


def test_fault_codes(me):
    at = f"/api/cars/{new(me)['id']}/codes"
    assert me.put(at, json={"codes": "nonsense"}).status_code == 400
    assert [i["key"] for i in me.put(at, json={"codes": "p0301, P0301 c1234"}).json()["result"]["items"]] == ["code:P0301", "code:C1234"]
    assert me.put(at, json={"codes": ""}).json()["result"]["items"] == []


def test_papers_cannot_be_waved_through(me):
    c = new(me)
    at = f"/api/cars/{c['id']}"
    r = me.put(f"{at}/checks/owner", json={"state": "no"}).json()["result"]
    assert r["kind"] == "stop"
    assert me.put(f"{at}/flag", json={"key": r["flags"][0]["key"], "cleared": True}).status_code == 409


def test_sample_and_reports(me):
    s = me.post("/api/sample").json()
    assert s["result"]["kind"] == "mechanic" and len(s["result"]["todo"]) == 1
    assert me.post("/api/sample").status_code == 400
    for c in (s, new(me), new(me, purpose="sell", make="<b>&", model="Ünï", year=None, mileage=None, price=None, vin="")):
        r = me.get(f"/api/cars/{c['id']}/report.pdf")
        assert r.status_code == 200 and r.content.startswith(b"%PDF-")


def test_the_report_shows_overruled_ai_findings(me, monkeypatch):
    s = me.post("/api/sample").json()
    f = next(f for f in s["findings"] if f["level"] == "serious")
    said, real = [], report._p
    monkeypatch.setattr(report, "_p", lambda v, *a: said.append(str(v)) or real(v, *a))
    me.put(f"/api/cars/{s['id']}/findings/{f['id']}", json={"status": "wrong"})
    me.get(f"/api/cars/{s['id']}/report.pdf")
    at = next(i for i, v in enumerate(said) if v.startswith("Seen by the AI"))
    assert f["issue"] in said[at + 1]


def test_deleting_the_account(me):
    before = files()
    me.post("/api/sample")
    assert files() > before
    assert me.post("/api/me/delete", json={"password": "wrong"}).status_code == 400
    assert me.post("/api/me/delete", json={"password": "long enough"}).status_code == 200
    assert files() == before and me.get("/api/me").status_code == 401


def test_a_restart_frees_an_interrupted_inspection(me):
    c = new(me)
    assert db.start_run(c["id"]) and db.start_run(c["id"]) is None
    db.init()
    now = me.get(f"/api/cars/{c['id']}").json()
    assert not now["running"] and "interrupted" in now["error"]
