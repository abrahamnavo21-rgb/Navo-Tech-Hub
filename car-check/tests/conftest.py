import io
import os
import sys
import tempfile

os.environ["CAR_DATA"] = tempfile.mkdtemp(prefix="car-test-")
os.environ["CAR_ALLOW_SIGNUP"] = "1"
for name in ("CAR_AI", "ANTHROPIC_API_KEY", "ANTHROPIC_AUTH_TOKEN"):
    os.environ.pop(name, None)
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

import pytest
from fastapi.testclient import TestClient
from PIL import Image

from carcheck import server

HEAD = {"x-car-app": "1"}
CAR = {"purpose": "buy", "make": "Toyota", "model": "Corolla", "year": 2016, "mileage": 120000, "unit": "km", "vin": "NZE1610012345", "price": 5000}


@pytest.fixture(scope="session", autouse=True)
def app():
    with TestClient(server.app, headers=HEAD) as c:
        yield c


@pytest.fixture
def make(app):
    def client():
        server._tries.clear()
        c = TestClient(server.app, headers=HEAD)
        r = c.post("/api/signup", json={"name": "Kollie Motors", "email": f"{os.urandom(6).hex()}@example.com", "password": "long enough"})
        assert r.status_code == 200, r.text
        return c
    return client


@pytest.fixture
def me(make):
    return make()


def picture(width=1200, height=800, kind="JPEG", **more):
    out = io.BytesIO()
    Image.new("RGB", (width, height), "gray").save(out, kind, **more)
    return out.getvalue()


def new(c, **more):
    r = c.post("/api/cars", json={**CAR, **more})
    assert r.status_code == 200, r.text
    return r.json()


def add(c, car, *slots):
    for s in slots:
        r = c.post(f"/api/cars/{car['id']}/photos/{s}", content=picture())
        assert r.status_code == 200, r.text
    return r.json()


def complete(c, car):
    """All photos looked at by a person, all checks answered with yes."""
    about = c.get("/api/about").json()
    now = add(c, car, *[p["key"] for p in about["photos"] if p["required"]])
    for p in now["photos"]:
        c.put(f"/api/cars/{car['id']}/photos/{p['id']}/looked", json={"looked": True})
    for k in about["checks"]:
        now = c.put(f"/api/cars/{car['id']}/checks/{k['key']}", json={"state": "yes"}).json()
    return now
