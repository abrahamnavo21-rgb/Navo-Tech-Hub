"""Web service for coaches. Run with: uvicorn app.server:app"""
import json
import os
import re
import shutil
import subprocess
import sys
import threading
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from functools import lru_cache
from pathlib import Path
from typing import Literal

import cv2
import numpy as np
from fastapi import Cookie, Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from . import config, db, media, report, store
from .analysis import summary
from .pitch import landmarks, lines
from .vision.camera import Camera
from .vision.pipeline import grab_frame

STATIC = Path(__file__).parent / "static"
EXT = {".mp4", ".mov", ".m4v", ".mkv", ".webm", ".avi", ".ts", ".mts", ".m2ts"}


@asynccontextmanager
async def lifespan(_):
    db.init()
    stop, proc = threading.Event(), None
    if os.environ.get("FOOTBALL_WORKER", "1") == "1":
        def keep_running():
            nonlocal proc
            while not stop.is_set():
                proc = subprocess.Popen([sys.executable, "-m", "app.worker"], cwd=config.ROOT)
                while proc.poll() is None and not stop.wait(1):
                    pass
                stop.wait(3)
        threading.Thread(target=keep_running, daemon=True).start()
    yield
    stop.set()
    if proc and proc.poll() is None:
        proc.terminate()


app = FastAPI(title="Navo Match Analysis", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def headers(request, call_next):
    r = await call_next(request)
    r.headers["X-Content-Type-Options"] = "nosniff"
    r.headers["Referrer-Policy"] = "same-origin"
    r.headers["Content-Security-Policy"] = ("default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; "
                                            "frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
    if request.url.path.startswith("/api/") and "cache-control" not in r.headers:
        r.headers["Cache-Control"] = "private, no-store"
    return r


# -- accounts ------------------------------------------------------------
class SignUp(BaseModel):
    name: str = Field(min_length=1, max_length=80)
    email: str = Field(max_length=200, pattern=r"^[^@\s]+@[^@\s]+\.[^@\s]+$")
    password: str = Field(min_length=10, max_length=200)


class Login(BaseModel):
    email: str = Field(max_length=200)
    password: str = Field(max_length=200)


TRIES = defaultdict(deque)


def slow_down(key, most=10, window=600):
    q, now = TRIES[key], time.time()
    while q and now - q[0] > window:
        q.popleft()
    if len(q) >= most:
        raise HTTPException(429, "Too many tries. Wait a few minutes and try again.")
    q.append(now)


def _enter(response, uid):
    response.set_cookie("session", db.open_session(uid), max_age=db.SESSION_DAYS * 86400, httponly=True,
                        samesite="strict", secure=config.SECURE_COOKIES)


def user(session: str | None = Cookie(None)):
    u = db.session_user(session)
    if not u:
        raise HTTPException(401, "Please sign in.")
    return u


@app.post("/api/signup")
def signup(body: SignUp, request: Request, response: Response):
    if not config.ALLOW_SIGNUP:
        raise HTTPException(403, "New accounts are closed. Ask the administrator for access.")
    slow_down(("signup", request.client.host))
    uid = db.add_user(body.email.strip().lower(), body.name.strip(), body.password)
    if not uid:
        raise HTTPException(409, "That email already has an account. Sign in instead.")
    _enter(response, uid)
    return {"ok": True}


@app.post("/api/login")
def login(body: Login, request: Request, response: Response):
    email = body.email.strip().lower()
    slow_down(("login", request.client.host, email))
    uid = db.check_login(email, body.password)
    if not uid:
        raise HTTPException(401, "Email or password is wrong.")
    _enter(response, uid)
    return {"ok": True}


@app.post("/api/logout")
def logout(response: Response, session: str | None = Cookie(None)):
    if session:
        db.close_session(session)
    response.delete_cookie("session")
    return {"ok": True}


@app.get("/api/me")
def me(u=Depends(user)):
    return {"name": u["name"], "email": u["email"]}


# -- matches -------------------------------------------------------------
class NewMatch(BaseModel):
    team: str = Field(min_length=1, max_length=60)
    opponent: str = Field(min_length=1, max_length=60)
    title: str = Field("", max_length=100)
    match_date: str = Field("", max_length=10, pattern=r"^(\d{4}-\d{2}-\d{2})?$")


def own_match(mid: str, u=Depends(user)):
    m = db.match(mid, u["id"]) if re.fullmatch(r"[0-9a-f]{32}", mid) else None
    if not m:
        raise HTTPException(404, "Match not found.")
    return m


def need(m, *status):
    if m["status"] not in status:
        raise HTTPException(409, "This match is not at that step.")


def public(m):
    return {k: m[k] for k in ("id", "title", "team", "opponent", "match_date", "status", "progress", "message", "error",
                              "info", "setup", "edits", "created")}


@app.get("/api/matches")
def list_matches(u=Depends(user)):
    return [public(m) for m in db.matches(u["id"])]


@app.post("/api/matches")
def new_match(body: NewMatch, u=Depends(user)):
    mid = db.add_match(u["id"], **{k: v.strip() for k, v in body.model_dump().items()})
    db.folder(mid).mkdir(parents=True)
    return {"id": mid}


@app.put("/api/matches/{mid}/video")
async def upload(request: Request, name: str, m=Depends(own_match)):
    need(m, "uploading", "failed")
    ext = Path(name).suffix.lower()
    if ext not in EXT:
        raise HTTPException(415, "Use an MP4, MOV, MKV, WEBM, AVI or TS video.")
    limit, folder = config.MAX_UPLOAD_MB * 1_000_000, db.folder(m["id"])
    size = int(request.headers.get("content-length") or 0)
    if size > limit:
        raise HTTPException(413, f"The video is larger than {config.MAX_UPLOAD_MB / 1000:g} GB.")
    if not media.room_for(folder, size):
        raise HTTPException(507, "The server is out of space. Delete old matches and try again.")
    part, got = folder / "upload.part", 0
    try:
        with open(part, "wb") as f:
            async for chunk in request.stream():
                got += len(chunk)
                if got > limit:
                    raise HTTPException(413, f"The video is larger than {config.MAX_UPLOAD_MB / 1000:g} GB.")
                f.write(chunk)
        if got == 0 or (size and got != size):
            raise HTTPException(400, "The upload was cut off. Please try again.")
    except BaseException:
        part.unlink(missing_ok=True)
        raise
    part.replace(folder / f"original{ext}")
    db.update(m["id"], status="uploaded", file=f"original{ext}", error="", progress=0)
    return {"ok": True}


@app.get("/api/matches/{mid}")
def get_match(m=Depends(own_match)):
    return public(m)


@app.delete("/api/matches/{mid}")
def delete_match(m=Depends(own_match)):
    db.remove(m["id"])
    shutil.rmtree(db.folder(m["id"]), ignore_errors=True)
    return {"ok": True}


# -- marking the pitch ---------------------------------------------------
@app.get("/api/pitch")
def pitch(length: float = 105, width: float = 68, _=Depends(user)):
    length, width = float(np.clip(length, 90, 120)), float(np.clip(width, 45, 90))
    return {"points": [dict(key=k, label=v[0], x=round(v[1], 2), y=round(v[2], 2)) for k, v in landmarks(length, width).items()],
            "lines": [np.round(p, 2).tolist() for p in lines(length, width)]}


@app.get("/api/matches/{mid}/frame")
def frame(t: float = 0, m=Depends(own_match)):
    if not m["info"]:
        raise HTTPException(409, "The video is still being prepared.")
    im = grab_frame(db.folder(m["id"]) / "video.mp4", float(np.clip(t, 0, m["info"]["duration"] - 0.2)))
    if im is None:
        raise HTTPException(404, "That moment could not be read. Try another.")
    return Response(cv2.imencode(".jpg", im, [cv2.IMWRITE_JPEG_QUALITY, 88])[1].tobytes(), media_type="image/jpeg",
                    headers={"Cache-Control": "private, max-age=3600"})


LANDMARK_KEYS = set(landmarks())


class Point(BaseModel):
    key: str
    x: float = Field(ge=-50, le=10000)
    y: float = Field(ge=-50, le=10000)


class Player(BaseModel):
    role: Literal["own", "opp", "own_gk", "opp_gk", "ref"]
    x: float = Field(ge=0, le=10000)
    y: float = Field(ge=0, le=10000)


class View(BaseModel):
    t: float = Field(ge=0, le=20000)
    points: list[Point] = Field(max_length=40)
    players: list[Player] = Field(default=[], max_length=40)


class Check(View):
    length: float = Field(105, ge=90, le=120)
    width: float = Field(68, ge=45, le=90)


class Setup(BaseModel):
    length: float = Field(105, ge=90, le=120)
    width: float = Field(68, ge=45, le=90)
    views: list[View] = Field(min_length=1, max_length=12)
    attack_right_first: bool = True
    second_half: float | None = Field(None, ge=0, le=20000)
    start: float = Field(0, ge=0, le=20000)
    end: float | None = Field(None, ge=0, le=20000)


def _known(points):
    keys = [p.key for p in points]
    if not set(keys) <= LANDMARK_KEYS or len(set(keys)) != len(keys):
        raise HTTPException(422, "Unknown or repeated pitch point.")


@app.post("/api/matches/{mid}/check")
def check_view(body: Check, m=Depends(own_match)):
    """Draw the pitch back onto the still so the coach can see if it fits."""
    _known(body.points)
    im = grab_frame(db.folder(m["id"]) / "video.mp4", body.t) if m["info"] else None
    if im is None:
        raise HTTPException(404, "That moment could not be read.")
    marks = landmarks(body.length, body.width)
    cam = Camera(im.shape[1], im.shape[0], body.length, body.width)
    try:
        match, err = cam.calibrate(im, [], [(p.x, p.y) for p in body.points], [marks[p.key][1:] for p in body.points], body.t)
    except ValueError as e:
        raise HTTPException(422, str(e)) from e
    H, out = np.linalg.inv(cam.S) @ cam.H(cam.pose), []
    for poly in cam.poly:
        q = np.c_[poly, np.ones(len(poly))] @ H.T
        run = []
        for a in q:
            if a[2] > 0.5 and abs(a[0] / a[2]) < 20000 and abs(a[1] / a[2]) < 20000:
                run.append([round(a[0] / a[2]), round(a[1] / a[2])])
            else:
                out.append(run)
                run = []
        out.append(run)
    return {"lines": [r for r in out if len(r) > 1], "match": round(match, 2), "error_px": round(err, 1),
            "good": bool(match > 0.45 and err < 25)}


@app.post("/api/matches/{mid}/start")
def start(body: Setup, m=Depends(own_match)):
    need(m, "setup", "ready")
    for v in body.views:
        _known(v.points)
    roles = {p.role for v in body.views for p in v.players}
    if not any(len(v.points) >= 4 for v in body.views):
        raise HTTPException(422, "Mark at least 4 pitch points on one frame.")
    if any(0 < len(v.points) < 4 for v in body.views):
        raise HTTPException(422, "Each marked frame needs at least 4 pitch points.")
    if not {"own", "opp"} <= roles:
        raise HTTPException(422, "Click at least one of your players and one opponent.")
    end = body.end or m["info"]["duration"]
    if end - body.start < 10:
        raise HTTPException(422, "Choose at least 10 seconds of video.")
    db.update(m["id"], only_if=["setup", "ready"], status="queued", setup=body.model_dump(), error="", progress=0,
              message="", started=time.time())
    return {"ok": True}


# -- results -------------------------------------------------------------
class Edits(BaseModel):
    names: dict[str, str] = Field(default={}, max_length=2000)
    passes: dict[str, Literal["ok", "failed", "remove"]] = Field(default={}, max_length=5000)


@lru_cache(maxsize=4)
def _loaded(folder, stamp):
    return store.load(Path(folder))


def _result(m):
    f = db.folder(m["id"])
    return _loaded(str(f), (f / "result.npz").stat().st_mtime_ns)


@lru_cache(maxsize=16)
def _summary(folder, stamp, edits):
    return summary.build(_loaded(folder, stamp), json.loads(edits))


def _built(m):
    need(m, "ready")
    f = db.folder(m["id"])
    return _summary(str(f), (f / "result.npz").stat().st_mtime_ns, json.dumps(m["edits"] or {}, sort_keys=True))


@app.get("/api/matches/{mid}/result")
def result(m=Depends(own_match)):
    return _built(m)


@app.put("/api/matches/{mid}/edits")
def edit(body: Edits, m=Depends(own_match)):
    need(m, "ready")
    if not all(k.isdigit() and len(v) <= 40 for k, v in body.names.items()):
        raise HTTPException(422, "Names can be up to 40 characters.")
    db.update(m["id"], edits=body.model_dump())
    return _built(db.match(m["id"]))


@app.get("/api/matches/{mid}/positions")
def positions(start: float, end: float, m=Depends(own_match)):
    """Player boxes and pitch positions for a stretch of video (max 60 s)."""
    need(m, "ready")
    r = _result(m)
    end = min(end, start + 60)
    t, out = r["t"], []
    a, b = np.searchsorted(t, start), np.searchsorted(t, end)
    rows = [[] for _ in range(max(0, b - a))]
    for k in r["tracks"]:
        i, j = np.searchsorted(k["t"], [start, end])
        for n in range(i, j):
            f = int(np.clip(np.searchsorted(t, k["t"][n] - 1e-3), 0, len(t) - 1)) - a
            if 0 <= f < len(rows):
                x1, y1, x2, y2 = k["box"][n]
                rows[f].append([k["id"], k["team"], round(float(k["xy"][n][0]), 1), round(float(k["xy"][n][1]), 1),
                                round(float(x1)), round(float(y1)), round(float(x2 - x1)), round(float(y2 - y1))])
    for n, p in enumerate(rows):
        q = r["ball"][a + n]
        out.append(dict(t=round(float(t[a + n]), 2), p=p, ball=np.round(q, 1).tolist() if np.isfinite(q[0]) else None))
    return out


@app.get("/api/matches/{mid}/video")
def video(m=Depends(own_match)):
    f = db.folder(m["id"]) / "video.mp4"
    if not f.exists():
        raise HTTPException(404, "The video is not ready.")
    return FileResponse(f, media_type="video/mp4")


@app.get("/api/matches/{mid}/player/{tid}.jpg")
def crop(tid: int, m=Depends(own_match)):
    f = db.folder(m["id"]) / "crops" / f"{tid}.jpg"
    if not f.exists():
        raise HTTPException(404, "No picture.")
    return FileResponse(f, media_type="image/jpeg", headers={"Cache-Control": "private, max-age=3600"})


@app.get("/api/matches/{mid}/report.pdf")
def pdf(m=Depends(own_match)):
    name = re.sub(r"[^A-Za-z0-9]+", "-", f"{m['team']}-v-{m['opponent']}").strip("-") or "match"
    return Response(report.build(_built(m), m), media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{name}-report.pdf"'})


app.mount("/", StaticFiles(directory=STATIC, html=True), name="static")
