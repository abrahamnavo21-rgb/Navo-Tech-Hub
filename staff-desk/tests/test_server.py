"""Accounts, privacy between businesses, records, scans and exports."""
import csv
import io
import os

from fastapi.testclient import TestClient

from conftest import HEAD
from staffdesk import config, db, server

PDF = b"%PDF-1.4\n%%EOF"


def test_accounts(app, boss):
    assert app.get("/api/staff").status_code == 401
    assert app.post("/api/login", json={"email": boss.email, "password": "wrong"}).status_code == 401
    assert "password" not in boss.get("/api/me").json()
    assert boss.post("/api/sample", headers={"x-staff-app": ""}).status_code == 403


def test_signup_closes_after_the_first_account(boss, monkeypatch):
    monkeypatch.setattr(config, "ALLOW_SIGNUP", False)
    c = TestClient(server.app, headers=HEAD)
    assert c.get("/api/about").json()["signup"] is False
    assert c.post("/api/signup", json={"name": "X", "email": "x@example.com", "password": "long enough"}).status_code == 403


def test_password_guessing_is_slowed(app):
    server._tries.clear()
    codes = [app.post("/api/login", json={"email": "x@example.com", "password": "nope"}).status_code for _ in range(12)]
    assert codes[:10] == [401] * 10 and codes[-1] == 429
    server._tries.clear()


def test_password_reset_signs_out(boss):
    assert db.set_password(boss.email, "a brand new one")
    assert boss.get("/api/me").status_code == 401
    assert boss.post("/api/login", json={"email": boss.email, "password": "a brand new one"}).status_code == 200


def test_businesses_cannot_see_each_other(boss, make):
    e = boss.post("/api/staff", json={"name": "Ama"}).json()["id"]
    d = boss.post(f"/api/staff/{e}/documents", json={"kind": "passport"}).json()["id"]
    boss.put(f"/api/documents/{d}/file", content=PDF)
    other = make()
    assert other.get("/api/staff").json() == []
    calls = [("get", f"staff/{e}"), ("put", f"staff/{e}", {"name": "x"}), ("delete", f"staff/{e}"), ("get", f"staff/{e}/record.pdf"),
             ("post", f"staff/{e}/documents", {"kind": "visa"}), ("put", f"documents/{d}", {"kind": "visa"}), ("delete", f"documents/{d}"),
             ("get", f"documents/{d}/file"), ("put", f"documents/{d}/file"), ("delete", f"documents/{d}/file"),
             ("get", f"staff/{e}/reminder"), ("post", f"staff/{e}/reminder", {"subject": "a", "body": "b"})]
    for method, path, *body in calls:
        assert other.request(method, "/api/" + path, json=body[0] if body else None).status_code == 404, path
    mine = other.post("/api/staff", json={"name": "Mine"}).json()["id"]
    assert other.post(f"/api/staff/{mine}/documents", json={"kind": "visa", "replaces": d}).status_code == 409
    assert len(boss.get(f"/api/staff/{e}").json()["documents"]) == 1


def test_records(boss):
    r = boss.post("/api/staff", json={"name": "  Ama   Boateng ", "email": " AMA@Example.com"}).json()
    assert r["name"] == "Ama Boateng" and r["email"] == "ama@example.com" and r["missing"] == ["national_id", "contract"]
    for bad in ({"name": " "}, {"name": "A", "email": "nope"}, {"name": "A", "started": "2024-02-31"}, {"name": "A", "email": "a@b.co, c@d.co"}):
        assert boss.post("/api/staff", json=bad).status_code == 422, bad
    docs = f"/api/staff/{r['id']}/documents"
    assert boss.post(docs, json={"kind": "other"}).status_code == 422
    assert boss.post(docs, json={"kind": "visa", "issued": "2025-01-02", "expires": "2025-01-01"}).status_code == 422
    boss.post(docs, json={"kind": "national_id"})
    assert boss.get(f"/api/staff/{r['id']}").json()["missing"] == ["contract"]


def test_scans(boss):
    e = boss.post("/api/staff", json={"name": "Zoë Ñ"}).json()["id"]
    d = boss.post(f"/api/staff/{e}/documents", json={"kind": "passport"}).json()["id"]
    url = f"/api/documents/{d}/file"
    assert boss.get(url).status_code == 404
    assert boss.put(url, content=b"<html><script>alert(1)</script>").status_code == 415
    assert boss.put(url, content=PDF + b"0" * config.MAX_FILE).status_code == 413
    before = set(os.listdir(config.FILES))
    assert boss.put(url, content=PDF).status_code == 200
    got = boss.get(url)
    assert got.content == PDF and got.headers["content-type"] == "application/pdf" and got.headers["cache-control"] == "no-store"
    boss.put(url, content=PDF + b"2")
    assert len(set(os.listdir(config.FILES)) - before) == 1         # the old scan is gone
    boss.delete(f"/api/staff/{e}")
    assert set(os.listdir(config.FILES)) == before


def test_deleting_the_account_erases_everything(boss):
    before = set(os.listdir(config.FILES))
    e = boss.post("/api/staff", json={"name": "Ama"}).json()["id"]
    d = boss.post(f"/api/staff/{e}/documents", json={"kind": "passport"}).json()["id"]
    boss.put(f"/api/documents/{d}/file", content=PDF)
    assert boss.post("/api/me/delete", json={"password": "wrong"}).status_code == 400
    assert boss.post("/api/me/delete", json={"password": "long enough"}).status_code == 200
    assert set(os.listdir(config.FILES)) == before and db.employee({"id": 1, "timezone": "UTC", "remind_days": [1], "required": []}, e) is None


def test_exports(boss):
    boss.post("/api/sample")
    assert boss.post("/api/sample").status_code == 400
    long = boss.post("/api/staff", json={"name": "=HYPERLINK(1) <b>", "phone": "+231 555-010", "notes": "line\n" * 300, "address": "x" * 2000}).json()["id"]
    rows = list(csv.reader(io.StringIO(boss.get("/api/staff.csv").text.lstrip("\ufeff"))))
    evil = next(r for r in rows if "HYPERLINK" in r[0])
    assert evil[0].startswith("'=") and evil[5] == "+231 555-010"
    for e in [long, *(s["id"] for s in boss.get("/api/staff").json())]:
        pdf = boss.get(f"/api/staff/{e}/record.pdf")
        assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF"
    boss.delete("/api/sample")
    assert [s["id"] for s in boss.get("/api/staff").json()] == [long]


def test_settings(boss):
    s = boss.get("/api/me").json()
    s.pop("email")
    ok = boss.put("/api/settings", json={**s, "remind_days": [7, 90, 7], "required": ["visa"]}).json()
    assert ok["remind_days"] == [90, 7] and ok["required"] == ["visa"]
    for bad in ({"timezone": "Mars/Base"}, {"remind_days": []}, {"remind_days": [0]}, {"send_hour": 24}, {"manager_email": ""}):
        assert boss.put("/api/settings", json={**s, **bad}).status_code == 422, bad
