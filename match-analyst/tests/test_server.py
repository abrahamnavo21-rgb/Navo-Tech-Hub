"""The web service: accounts, privacy between coaches, uploads and results."""
import subprocess

import pytest
from fastapi.testclient import TestClient

from matchlab import runner, server

HEAD = {"x-match-app": "1"}


@pytest.fixture(scope="module", autouse=True)
def quiet():
    """No analysis is started during these tests."""
    keep, runner.Runner.run = runner.Runner.run, lambda self: None
    yield
    runner.Runner.run = keep


@pytest.fixture(scope="module")
def make():
    with TestClient(server.app, headers=HEAD) as first:
        def client(email):
            server._tries.clear()
            c = TestClient(server.app, headers=HEAD)
            assert c.post("/api/signup", json={"email": email, "password": "long enough"}).status_code == 200
            return c
        client.anonymous = first
        yield client


@pytest.fixture(scope="module")
def ann(make):
    return make("ann@example.com")


@pytest.fixture(scope="module")
def sample(ann):
    return ann.post("/api/sample").json()["id"]


@pytest.fixture(scope="module")
def clip(tmp_path_factory):
    path = tmp_path_factory.mktemp("c") / "c.mp4"
    subprocess.run(["ffmpeg", "-v", "error", "-f", "lavfi", "-i", "testsrc2=s=640x360:r=10:d=8", "-pix_fmt", "yuv420p", str(path)], check=True)
    return path.read_bytes()


def test_accounts(make, ann):
    anon = make.anonymous
    assert anon.get("/api/matches").status_code == 401
    assert anon.post("/api/signup", json={"email": "ANN@example.com ", "password": "long enough"}).status_code == 400
    assert anon.post("/api/signup", json={"email": "new@example.com", "password": "short"}).status_code == 400
    assert anon.post("/api/login", json={"email": "ann@example.com", "password": "wrong wrong"}).status_code == 401
    assert ann.get("/api/me").json() == {"email": "ann@example.com"}


def test_password_guessing_is_slowed(make):
    server._tries.clear()
    codes = [make.anonymous.post("/api/login", json={"email": "x@example.com", "password": "nope"}).status_code for _ in range(12)]
    assert codes[:10] == [401] * 10 and codes[-1] == 429
    server._tries.clear()


def test_requests_from_other_sites_are_refused(ann):
    assert ann.post("/api/sample", headers={"x-match-app": ""}).status_code == 403


def test_sample_results(ann, sample):
    r = ann.get(f"/api/matches/{sample}/result").json()
    assert len(r["players"]) == 22 and r["passes"] and r["weaknesses"] and r["training"]
    pdf = ann.get(f"/api/matches/{sample}/report.pdf")
    assert pdf.content[:4] == b"%PDF" and "Riverside-FC" in pdf.headers["content-disposition"]
    p = ann.get(f"/api/matches/{sample}/positions?start=60&seconds=10").json()
    assert len(p["t"]) == 50 and len(p["players"]) == 22


def test_naming(ann, sample):
    names = ann.get(f"/api/matches/{sample}").json()["names"]
    names["A9"] = {"number": "9", "name": "Zoë <b>"}
    assert ann.put(f"/api/matches/{sample}/names", json={"names": names}).status_code == 200
    labels = {p["label"] for p in ann.get(f"/api/matches/{sample}/result").json()["players"]}
    assert "Zoë <b>" in labels
    assert ann.get(f"/api/matches/{sample}/report.pdf").status_code == 200
    names["A8"] = {"number": "9"}
    bad = ann.put(f"/api/matches/{sample}/names", json={"names": names})
    assert bad.status_code == 400 and "same time" in bad.json()["detail"]


def test_coaches_cannot_see_each_other(make, ann, sample):
    bob = make("bob@example.com")
    assert bob.get("/api/matches").json() == []
    for path in ("", "/result", "/tracks", "/video", "/report.pdf", "/positions?start=0", "/frame?t=0", "/faces/A1"):
        assert bob.get(f"/api/matches/{sample}{path}").status_code == 404, path
    assert bob.delete(f"/api/matches/{sample}").status_code == 404
    assert bob.put(f"/api/matches/{sample}/names", json={"names": {}}).status_code == 404
    assert ann.get(f"/api/matches/{sample}").status_code == 200


def begin(c, size):
    return c.post("/api/matches", json={"ours": "A", "theirs": "B", "played": "2026-05-01", "bytes": size}).json()["id"]


def test_upload_in_pieces_and_setup(ann, clip):
    mid = begin(ann, len(clip))
    url, half = f"/api/matches/{mid}/video", len(clip) // 2
    assert ann.put(url + "?offset=0", content=clip[:half]).json() == {"received": half}
    again = ann.put(url + "?offset=0", content=clip[:half])
    assert again.status_code == 409 and again.json()["received"] == half
    assert ann.post(url + "/done").status_code == 409
    assert ann.put(f"{url}?offset={half}", content=clip[half:] + b"extra").status_code == 413
    assert ann.put(f"{url}?offset={half}", content=clip[half:]).status_code == 200
    m = ann.post(url + "/done").json()
    assert m["status"] == "setup" and (m["width"], m["height"]) == (640, 360) and m["playable"]
    assert ann.get(f"/api/matches/{mid}/frame?t=2").content[:2] == b"\xff\xd8"
    assert ann.get(url, headers={"range": "bytes=0-9"}).status_code == 206

    from test_vision import SIZE, view, visible_marks
    points = [{"id": p["id"], "at": [v / 2 for v in p["at"]]} for p in visible_marks(view(12))]
    fit = ann.post(f"/api/matches/{mid}/calibrate", json={"t": 2, "points": points}).json()
    assert SIZE == (1280, 720) and fit["error"] < 0.1 and fit["lines"]
    setup = {"calibrations": [{"t": 2, "points": points}], "kit_ours": "#ffffff", "kit_theirs": "#ff0000", "direction": 1}
    def put(**change):
        return ann.put(f"/api/matches/{mid}/setup", json={**setup, **change})
    assert put(kit_theirs="#fefefe").status_code == 400
    assert put(second_half=6, half_end=7).status_code == 400
    assert put(calibrations=[{"t": 2, "points": points[:3]}]).status_code == 400
    assert put(direction=3).status_code == 422
    assert put().json()["status"] == "queued"
    assert put().status_code == 409
    assert ann.post(f"/api/matches/{mid}/cancel").json()["status"] == "setup"
    assert ann.get(f"/api/matches/{mid}/result").status_code == 409
    assert ann.delete(f"/api/matches/{mid}").status_code == 200
    import os
    assert not os.path.exists(server.config.folder(mid))


def test_a_file_that_is_no_video_is_removed(ann):
    mid = begin(ann, 5)
    ann.put(f"/api/matches/{mid}/video?offset=0", content=b"hello")
    assert ann.post(f"/api/matches/{mid}/video/done").status_code == 400
    assert ann.get(f"/api/matches/{mid}").status_code == 404


def test_deleting_an_account_erases_everything(make):
    import os
    c = make("gone@example.com")
    mid = c.post("/api/sample").json()["id"]
    assert os.path.exists(server.config.folder(mid))
    assert c.post("/api/me/delete", json={"password": "not this one"}).status_code == 400
    assert c.post("/api/me/delete", json={"password": "long enough"}).status_code == 200
    assert not os.path.exists(server.config.folder(mid))
    assert c.get("/api/me").status_code == 401
