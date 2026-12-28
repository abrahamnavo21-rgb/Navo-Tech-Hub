import subprocess
import uuid

import numpy as np
import pytest
from fastapi.testclient import TestClient

from app import config, db, media, server, store, worker
from app.vision.pipeline import VideoError
from tests.sim import match


@pytest.fixture
def web(tmp_path, monkeypatch):
    monkeypatch.setattr(db, "DATA", tmp_path)
    monkeypatch.setenv("FOOTBALL_WORKER", "0")
    server.TRIES.clear()
    with TestClient(server.app) as c:
        yield c


def join(web, email="coach@example.com"):
    c = TestClient(server.app)
    assert c.post("/api/signup", json=dict(name="Coach", email=email, password="long-enough-pw")).status_code == 200
    return c


def clip(path, *extra, secs=12, size="1280x720"):
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-f", "lavfi", "-i", f"testsrc=size={size}:rate=25:duration={secs}",
                    "-pix_fmt", "yuv420p", *extra, str(path)], check=True)
    return path.read_bytes()


def add(c, data=None, name="a.mp4"):
    mid = c.post("/api/matches", json=dict(team="Us", opponent="Them")).json()["id"]
    if data is not None:
        assert c.put(f"/api/matches/{mid}/video", params=dict(name=name), content=data).status_code == 200
    return mid


def ready(c, **kw):
    mid = add(c)
    res, _ = match(4, **kw)
    store.save(db.folder(mid), dict(res, crops={1: b"jpg"}))
    db.update(mid, status="ready", info=res["info"])
    return mid


SETUP = dict(views=[dict(t=0, points=[dict(key=k, x=i * 9, y=i * i) for i, k in enumerate(
    ("corner_far_left", "half_far", "centre", "circle_near"))], players=[dict(role="own", x=1, y=1), dict(role="opp", x=2, y=2)])])


def test_accounts(web):
    assert web.get("/api/matches").status_code == 401
    c = join(web)
    assert c.get("/api/me").json()["name"] == "Coach"
    assert web.post("/api/signup", json=dict(name="X", email="COACH@example.com", password="long-enough-pw")).status_code == 409
    assert web.post("/api/signup", json=dict(name="X", email="b@example.com", password="short")).status_code == 422
    assert web.post("/api/login", json=dict(email="coach@example.com", password="wrong")).status_code == 401
    c.post("/api/logout")
    assert c.get("/api/me").status_code == 401


def test_login_attempts_are_limited(web):
    codes = [web.post("/api/login", json=dict(email="a@b.co", password="x")).status_code for _ in range(12)]
    assert codes[0] == 401 and codes[-1] == 429


def test_coaches_cannot_reach_each_other(web):
    a, b = join(web), join(web, "other@example.com")
    mid = ready(a)
    for url in ("", "/result", "/report.pdf", "/video", "/frame", "/player/1.jpg", "/positions?start=0&end=5"):
        assert b.get(f"/api/matches/{mid}{url}").status_code == 404
    assert b.delete(f"/api/matches/{mid}").status_code == 404
    assert b.put(f"/api/matches/{mid}/edits", json={}).status_code == 404
    assert b.post(f"/api/matches/{mid}/start", json=SETUP).status_code == 404
    assert b.get("/api/matches").json() == []


@pytest.mark.parametrize("bad", ["..%2f..%2fapp.db", "%00", uuid.uuid4().hex, "x" * 32])
def test_odd_ids(web, bad):
    assert join(web).get(f"/api/matches/{bad}").status_code == 404


def test_upload_to_ready(web, tmp_path):
    c = join(web)
    mid = add(c, clip(tmp_path / "a.mp4"))
    worker.handle(db.claim())
    m = c.get(f"/api/matches/{mid}").json()
    assert m["status"] == "setup" and m["info"]["width"] == 1280 and m["info"]["duration"] == pytest.approx(12, abs=0.2)
    assert c.get(f"/api/matches/{mid}/frame?t=3").content[:2] == b"\xff\xd8"
    part = c.get(f"/api/matches/{mid}/video", headers={"Range": "bytes=0-99"})
    assert part.status_code == 206 and len(part.content) == 100          # seeking in the browser
    assert c.post(f"/api/matches/{mid}/start", json=SETUP).status_code == 200
    assert c.post(f"/api/matches/{mid}/start", json=SETUP).status_code == 409
    res, _ = match(1)
    worker.handle(db.claim(), lambda path, setup, progress: res)
    assert c.get(f"/api/matches/{mid}/result").json()["passes"]
    assert c.get(f"/api/matches/{mid}/report.pdf").content[:4] == b"%PDF"
    c.delete(f"/api/matches/{mid}")
    assert not db.folder(mid).exists()


def test_pitch_drawing_and_fit_check(web, tmp_path):
    c = join(web)
    d = c.get("/api/pitch").json()
    assert len(d["points"]) == 33 and len(d["lines"]) == 9
    mid = add(c, clip(tmp_path / "a.mp4", secs=2))
    worker.handle(db.claim())
    # a view looking down on the pitch from the near side
    from app.vision.camera import Camera
    cam = Camera(1280, 720)
    pose = (np.array([[1, 0, 0], [0, 0.4, 0.9165], [0, -0.9165, 0.4]]), 900.0, np.array([52.5, 110.0, -30.0]))
    pts = []
    for p in d["points"]:
        q = cam.H(pose) @ [p["x"], p["y"], 1]
        x, y = q[0] / q[2] / cam.s, q[1] / q[2] / cam.s
        if q[2] > 0 and 0 < x < 1280 and 0 < y < 720:
            pts.append(dict(key=p["key"], x=x, y=y))
    assert len(pts) >= 6
    good = c.post(f"/api/matches/{mid}/check", json=dict(t=0, points=pts))
    assert good.status_code == 200 and good.json()["error_px"] < 6 and good.json()["lines"]
    line = [p for p in pts if p["key"] in ("half_far", "centre", "circle_far", "circle_near")]
    assert c.post(f"/api/matches/{mid}/check", json=dict(t=0, points=line)).status_code == 422
    mixed = [dict(a, key=b["key"]) for a, b in zip(pts, pts[3:] + pts[:3])]
    assert c.post(f"/api/matches/{mid}/check", json=dict(t=0, points=mixed)).status_code == 422 or \
        not c.post(f"/api/matches/{mid}/check", json=dict(t=0, points=mixed)).json()["good"]


def test_other_formats_are_converted(web, tmp_path):
    raw = tmp_path / "x"
    raw.mkdir()
    clip(raw / "a.mkv", "-c:v", "mpeg4", secs=3)
    info = media.prepare(raw, raw / "a.mkv")
    assert info["fps"] == pytest.approx(25) and not (raw / "a.mkv").exists()
    assert media.inspect(raw / "video.mp4")[0]["codec_name"] == "h264"


@pytest.mark.parametrize("data", [b"not a video", b"#EXTM3U\n#EXT-X-TARGETDURATION:9\n#EXTINF:9,\nfile:///etc/passwd\n",
                                  b"ffconcat version 1.0\nfile /etc/passwd\n"])
def test_hostile_files_are_refused(web, data):
    c = join(web)
    mid = add(c, data)
    worker.handle(db.claim())
    m = c.get(f"/api/matches/{mid}").json()
    assert m["status"] == "failed" and "not a video" in m["error"]
    assert c.put(f"/api/matches/{mid}/video", params=dict(name="a.mp4"), content=b"x").status_code == 200   # can retry


def test_upload_limits(web, monkeypatch):
    c = join(web)
    mid = add(c)
    put = lambda name, body: c.put(f"/api/matches/{mid}/video", params=dict(name=name), content=body).status_code
    assert put("a.exe", b"x") == 415 and put("a.mp4", b"") == 400
    monkeypatch.setattr(config, "MAX_UPLOAD_MB", 0)
    assert put("a.mp4", b"xx") == 413
    assert not list(db.folder(mid).iterdir())


def test_portrait_video_is_explained(web, tmp_path):
    c = join(web)
    mid = add(c, clip(tmp_path / "p.mp4", secs=2, size="720x1280"))
    worker.handle(db.claim())
    assert "landscape" in c.get(f"/api/matches/{mid}").json()["error"]


def test_setup_is_checked(web):
    c = join(web)
    mid = add(c)
    db.update(mid, status="setup", info=dict(width=1280, height=720, fps=25, duration=60))
    go = lambda **k: c.post(f"/api/matches/{mid}/start", json={**SETUP, **k}).status_code
    v = SETUP["views"][0]
    assert go(views=[]) == 422
    assert go(views=[dict(v, points=v["points"][:3])]) == 422
    assert go(views=[dict(v, players=v["players"][:1])]) == 422
    assert go(views=[dict(v, points=[dict(key="nope", x=1, y=1)] * 4)]) == 422
    assert go(start=55) == 422 and go() == 200


def test_edits(web):
    c = join(web)
    mid = ready(c)
    a = c.get(f"/api/matches/{mid}/result").json()
    p = next(p for p in a["passes"] if p["team"] == "own" and p["ok"])
    b = c.put(f"/api/matches/{mid}/edits", json=dict(names={"2": "<b>Yaw"}, passes={p["key"]: "failed"})).json()
    assert b["passing"]["own"]["ok"] == a["passing"]["own"]["ok"] - 1
    assert any(q["name"] == "<b>Yaw" for q in b["players"])
    assert c.put(f"/api/matches/{mid}/edits", json=dict(names={"../x": "a"})).status_code == 422
    pos = c.get(f"/api/matches/{mid}/positions?start=10&end=11").json()
    assert 4 <= len(pos) <= 6 and len(pos[0]["p"]) == 22


def test_problems_reach_the_coach(web):
    c = join(web)
    mid = add(c)

    def run(error):
        db.update(mid, status="queued", setup=SETUP)

        def boom(*_):
            raise error
        worker.handle(db.claim(), boom)
        return c.get(f"/api/matches/{mid}").json()
    m = run(VideoError("Mark the pitch again."))
    assert m["status"] == "setup" and m["error"] == "Mark the pitch again."
    m = run(RuntimeError("/secret/path"))
    assert m["status"] == "setup" and "secret" not in m["error"]


def test_restart_picks_work_up_again_and_delete_stops_it(web):
    c = join(web)
    mid = add(c)
    db.update(mid, status="queued", setup=SETUP)
    db.claim()
    assert db.claim() is None
    db.requeue_interrupted()
    job = db.claim()
    assert job["id"] == mid
    c.delete(f"/api/matches/{mid}")
    worker.handle(job, lambda p, s, progress: progress(0.5, "x"))       # must not raise or recreate it
    worker.handle(job, lambda p, s, progress: match(1)[0])
    assert db.match(mid) is None and not db.folder(mid).exists()
