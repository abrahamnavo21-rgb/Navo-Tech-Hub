"""The web service. Start with: uvicorn matchlab.server:app"""
import json
import os
import re
import shutil
import threading
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from datetime import date
from typing import Annotated, Literal

import cv2
import numpy as np
from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator
from starlette.concurrency import run_in_threadpool

from . import camera, config, db, pipeline, pitch, report
from .runner import Runner

WEB = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "web")
COOKIE = "match_session"
CHUNK = 16 * 1024 * 1024


@asynccontextmanager
async def lifespan(_):
    db.init()
    runner = Runner()
    runner.start()
    yield
    runner.stop.set()
    runner.join(10)


app = FastAPI(title="Navo Match Analyst", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def guard(request: Request, call_next):
    # Browsers cannot add this header from another site without permission, which stops forged requests.
    if request.method not in ("GET", "HEAD") and request.headers.get("x-match-app") != "1":
        return JSONResponse({"detail": "Missing x-match-app header"}, 403)
    response = await call_next(request)
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers.setdefault("Cache-Control", "private, no-cache")
    return response


@app.exception_handler(pipeline.UserError)
@app.exception_handler(camera.CalibrationError)
async def user_error(_, exc):
    return JSONResponse({"detail": str(exc)}, 400)


# ---------- accounts ----------

_tries, _tries_lock = defaultdict(deque), threading.Lock()


def limit(key, most, seconds):
    now = time.time()
    with _tries_lock:
        q = _tries[key]
        while q and q[0] < now - seconds:
            q.popleft()
        if len(q) >= most:
            raise HTTPException(429, "Too many attempts. Wait a few minutes and try again.")
        q.append(now)
        if len(_tries) > 10000:
            for k in [k for k, v in _tries.items() if not v or v[-1] < now - 3600]:
                del _tries[k]


class Login(BaseModel):
    email: str = Field(max_length=200)
    password: str = Field(max_length=200)

    @field_validator("email")
    @classmethod
    def tidy(cls, v):
        v = v.strip().lower()
        if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", v):
            raise ValueError("Enter a valid email address.")
        return v


def coach(request: Request):
    token = request.cookies.get(COOKIE)
    who = db.session_coach(token) if token else None
    if not who:
        raise HTTPException(401, "Please sign in.")
    return who


Coach = Annotated[dict, Depends(coach)]


def _enter(response, coach_id):
    response.set_cookie(COOKIE, db.open_session(coach_id), max_age=db.SESSION_DAYS * 86400, httponly=True, samesite="strict", secure=config.SECURE_COOKIE)


@app.post("/api/signup")
def signup(body: Login, request: Request, response: Response):
    if not config.ALLOW_SIGNUP:
        raise HTTPException(403, "New accounts are closed. Ask the person who runs this service.")
    limit(("signup", request.client.host), 10, 3600)
    if len(body.password) < 10:
        raise HTTPException(400, "Use a password of at least 10 characters.")
    new = db.add_coach(body.email, body.password)
    if new is None:
        raise HTTPException(400, "There is already an account with this email. Sign in instead.")
    _enter(response, new)
    return {"email": body.email}


@app.post("/api/login")
def login(body: Login, request: Request, response: Response):
    limit(("login", body.email), 10, 600)
    limit(("login-ip", request.client.host), 60, 600)
    who = db.check_coach(body.email, body.password)
    if who is None:
        raise HTTPException(401, "The email or password is not right.")
    _enter(response, who)
    return {"email": body.email}


@app.post("/api/logout")
def logout(request: Request, response: Response):
    if token := request.cookies.get(COOKIE):
        db.close_session(token)
    response.delete_cookie(COOKIE)
    return {}


@app.get("/api/me")
def me(who: Coach):
    return {"email": who["email"]}


class Password(BaseModel):
    password: str = Field(max_length=200)


@app.post("/api/me/delete")
def delete_me(body: Password, who: Coach, response: Response):
    limit(("login", who["email"]), 10, 600)
    if db.check_coach(who["email"], body.password) != who["id"]:
        raise HTTPException(400, "The password is not right.")
    ids = [m["id"] for m in db.matches(who["id"])]
    db.delete_coach(who["id"])
    for mid in ids:
        _erase(mid)
    response.delete_cookie(COOKIE)
    return {}


# ---------- matches ----------

def own_match(mid: str, who: Coach):
    m = db.match(mid, who["id"]) if re.fullmatch(r"[0-9a-f]{32}", mid) else None
    if m is None:
        raise HTTPException(404, "This match does not exist.")
    return m


Match = Annotated[dict, Depends(own_match)]
_locks = defaultdict(threading.Lock)


def _erase(mid):
    folder = config.folder(mid)
    for _ in range(20):         # the analysis may still be writing for a moment
        shutil.rmtree(folder, ignore_errors=True)
        if not os.path.exists(folder):
            break
        time.sleep(0.25)
    _locks.pop(mid, None)


def public(m):
    hidden = {"coach", "queued"}
    return {k: v for k, v in m.items() if k not in hidden}


Name = Annotated[str, Field(min_length=1, max_length=60)]


class NewMatch(BaseModel):
    ours: Name
    theirs: Name
    played: date
    bytes: int = Field(gt=0)

    @field_validator("ours", "theirs")
    @classmethod
    def tidy(cls, v):
        v = " ".join(v.split())
        if not v:
            raise ValueError("Enter both team names.")
        return v


def _room(who):
    if len(db.matches(who["id"])) >= config.MAX_MATCHES:
        raise HTTPException(400, "You have reached the limit on saved matches. Delete an old one first.")


@app.get("/api/matches")
def list_matches(who: Coach):
    return [public(m) for m in db.matches(who["id"])]


@app.post("/api/matches")
def new_match(body: NewMatch, who: Coach):
    _room(who)
    if body.bytes > config.MAX_BYTES:
        raise HTTPException(400, f"The video is too big. The limit is {config.MAX_BYTES / 1e9:g} GB.")
    if shutil.disk_usage(config.DATA).free < body.bytes * 1.3 + 1e9:
        raise HTTPException(507, "The server does not have enough free space for this video.")
    mid = db.add_match(who["id"], body.ours, body.theirs, body.played.isoformat(), body.bytes)
    os.makedirs(config.folder(mid))
    return public(db.match(mid))


@app.post("/api/sample")
def new_sample(who: Coach):
    _room(who)
    mid = db.add_match(who["id"], "Riverside FC", "Hillview United", date.today().isoformat(), sample=True)
    os.makedirs(config.folder(mid))
    names = pipeline.make_sample(config.folder(mid))
    db.update(mid, names=names, progress=1)
    return public(db.match(mid))


@app.get("/api/matches/{mid}")
def get_match(m: Match):
    return public(m)


@app.delete("/api/matches/{mid}")
def delete_match(m: Match):
    db.delete_match(m["id"])
    _erase(m["id"])
    return {}


@app.put("/api/matches/{mid}/video")
async def upload(m: Match, request: Request, offset: int):
    """Takes one piece of the video. After a dropped connection, continue from `received`."""
    if m["status"] != "uploading":
        raise HTTPException(409, "This match already has a video.")
    lock = _locks[m["id"]]
    if not lock.acquire(blocking=False):
        raise HTTPException(409, "Another upload of this video is running.")
    try:
        m = db.match(m["id"])
        if offset != m["received"]:
            return JSONResponse({"detail": "Continue from the last saved piece.", "received": m["received"]}, 409)
        got = bytearray()
        async for part in request.stream():
            got += part
            if len(got) > CHUNK or offset + len(got) > m["bytes"]:
                raise HTTPException(413, "This piece is too big.")
        def write():
            path = os.path.join(config.folder(m["id"]), "video")
            with open(path, "r+b" if os.path.exists(path) else "wb") as f:
                f.seek(offset)
                f.write(got)
                f.truncate()
            db.update(m["id"], received=offset + len(got))
        await run_in_threadpool(write)
        return {"received": offset + len(got)}
    finally:
        lock.release()


@app.post("/api/matches/{mid}/video/done")
def uploaded(m: Match):
    if m["status"] != "uploading" or m["received"] != m["bytes"]:
        raise HTTPException(409, "The video has not fully arrived yet.")
    try:
        info = pipeline.probe(os.path.join(config.folder(m["id"]), "video"))
    except pipeline.UserError:
        db.delete_match(m["id"])
        _erase(m["id"])
        raise
    db.move(m["id"], ["uploading"], "setup", **info)
    return public(db.match(m["id"]))


def _video(m):
    path = os.path.join(config.folder(m["id"]), "video")
    if m["status"] == "uploading" or m["sample"] or not os.path.exists(path):
        raise HTTPException(404, "There is no video for this match.")
    return path


@app.get("/api/matches/{mid}/frame")
def frame(m: Match, t: float):
    ok, jpg = cv2.imencode(".jpg", pipeline.grab_frame(_video(m), t), [cv2.IMWRITE_JPEG_QUALITY, 88])
    return Response(jpg.tobytes(), media_type="image/jpeg", headers={"Cache-Control": "private, max-age=3600"})


class Point(BaseModel):
    id: str
    at: tuple[float, float]


class Calibration(BaseModel):
    t: float = Field(ge=0)
    points: list[Point] = Field(max_length=40)

    @field_validator("points")
    @classmethod
    def known(cls, v):
        ids = [p.id for p in v]
        if len(set(ids)) != len(ids) or not set(ids) <= pitch.landmarks().keys():
            raise ValueError("Unknown or repeated pitch point.")
        return v


class Size(BaseModel):
    length: float = Field(105, ge=60, le=120)
    width: float = Field(68, ge=42, le=90)


class CalibrationCheck(Size, Calibration):
    pass


@app.get("/api/landmarks")
def landmarks(length: float = 105, width: float = 68):
    size = Size(length=length, width=width)
    return {"points": [{"id": k, "name": n, "x": x, "y": y} for k, (n, x, y) in pitch.landmarks(size.length, size.width).items()],
            "lines": pitch.markings(size.length, size.width)}


def _fit(c, size, m):
    marks = pitch.landmarks(size.length, size.width)
    return camera.calibrate([p.at for p in c.points], [marks[p.id][1:] for p in c.points], (m["width"], m["height"]))


@app.post("/api/matches/{mid}/calibrate")
def calibrate(m: Match, body: CalibrationCheck):
    """Fits the marked points and returns the pitch lines as they fall on the picture."""
    H, error, worst = _fit(body, body, m)
    back = np.linalg.inv(H)
    lines = []
    for line in pitch.markings(body.length, body.width):
        part = []
        for a, b in zip(line[:-1], line[1:]):
            for f in np.linspace(0, 1, 13)[:-1]:
                q = back @ (a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f, 1)
                # Keep only what lies in front of the camera and near the picture.
                if q[2] > 1e-9 and abs(q[0] / q[2]) < 4 * m["width"] and abs(q[1] / q[2]) < 4 * m["height"]:
                    part.append([round(q[0] / q[2], 1), round(q[1] / q[2], 1)])
                elif part:
                    lines.append(part)
                    part = []
        if part:
            q = back @ (*line[-1], 1)
            if q[2] > 1e-9 and abs(q[0] / q[2]) < 4 * m["width"]:
                part.append([round(q[0] / q[2], 1), round(q[1] / q[2], 1)])
            lines.append(part)
    return {"error": round(error, 2), "worst": body.points[worst].id, "lines": lines}


Colour = Annotated[str, Field(pattern=r"^#[0-9a-fA-F]{6}$")]


class Setup(Size):
    calibrations: list[Calibration] = Field(min_length=1, max_length=20)
    kit_ours: Colour
    kit_theirs: Colour
    direction: Literal[1, -1]
    start: float | None = Field(None, ge=0)
    end: float | None = Field(None, gt=0)
    half_end: float | None = Field(None, gt=0)
    second_half: float | None = Field(None, gt=0)
    model: Literal["fast", "accurate"] = "fast"


@app.put("/api/matches/{mid}/setup")
def start(m: Match, body: Setup):
    _video(m)
    times = [x for x in (body.start or 0.0, body.half_end, body.second_half, body.end or m["seconds"]) if x is not None]
    if any(b < a for a, b in zip(times[:-1], times[1:])) or times[-1] > m["seconds"] + 1 or times[-1] - times[0] < 5:
        raise HTTPException(400, "Check the times: start, end of first half, start of second half and end must follow each other.")
    if body.half_end is not None and body.second_half is None:
        raise HTTPException(400, "Enter when the second half starts, or leave both half-time fields empty.")
    from .tracker import colour_distance, hex_to_lab
    if colour_distance(hex_to_lab(body.kit_ours), hex_to_lab(body.kit_theirs)) < 14:
        raise HTTPException(400, "The two shirt colours are almost the same. Pick them from the picture.")
    for c in body.calibrations:
        _fit(c, body, m)
    if not db.move(m["id"], ["setup", "ready", "failed"], "queued", setup=body.model_dump(), queued=time.time(),
                   progress=0, stage="Waiting for its turn", seconds_left=None, error=None):
        raise HTTPException(409, "This match is already being analysed.")
    return public(db.match(m["id"]))


@app.post("/api/matches/{mid}/cancel")
def cancel(m: Match):
    db.move(m["id"], ["queued", "running"], "setup", stage="", progress=0, seconds_left=None)
    return public(db.match(m["id"]))


# ---------- results ----------

def _ready(m):
    if m["status"] != "ready":
        raise HTTPException(409, "The analysis is not finished yet.")
    return config.folder(m["id"])


@app.get("/api/matches/{mid}/result")
def result(m: Match):
    return FileResponse(os.path.join(_ready(m), "result.json"), media_type="application/json")


@app.get("/api/matches/{mid}/tracks")
def tracks(m: Match):
    with open(os.path.join(_ready(m), "tracks.json")) as f:
        return json.load(f)


@app.get("/api/matches/{mid}/positions")
def positions(m: Match, start: float, seconds: float = 60):
    """Where everyone is, in tenths of a metre as seen from the camera, for the moving pitch view."""
    folder = _ready(m)
    seconds = min(max(seconds, 1), 120)
    with np.load(os.path.join(folder, "rest.npz")) as rest:
        t, ball = rest["t"], rest["ball"]
    a, b = np.searchsorted(t, (start, start + seconds))
    xy = np.load(os.path.join(folder, "xy.npy"), mmap_mode="r")[:, a:b]
    def pack(p):
        return [None if not np.isfinite(x) else [round(float(x) * 10), round(float(y) * 10)] for x, y in p]
    shown = np.flatnonzero(np.isfinite(xy[:, :, 0]).any(1)) if b > a else []
    return {"t": [round(float(x), 3) for x in t[a:b]], "ball": pack(ball[a:b]), "players": {int(n): pack(xy[n]) for n in shown}}


class PlayerName(BaseModel):
    number: str = Field("", pattern=r"^\d{0,3}$")
    name: str = Field("", max_length=40)
    ignore: bool = False

    @field_validator("name")
    @classmethod
    def tidy(cls, v):
        return " ".join(v.split())


class Names(BaseModel):
    names: dict[Annotated[str, Field(pattern=r"^[AB]\d{1,6}$")], PlayerName] = Field(max_length=3000)


@app.put("/api/matches/{mid}/names")
def set_names(m: Match, body: Names):
    folder = _ready(m)
    names = {k: v.model_dump() for k, v in body.names.items() if v.number or v.name or v.ignore}
    with _locks[m["id"]]:
        tr = pipeline._load(os.path.join(folder, "tracking.pkl"))
        clash = pipeline.clashes(tr, names)
        if clash:
            number, a, b = clash[0]
            raise HTTPException(400, f"Tracks {a} and {b} both have number {number}, but they are on the pitch in different places at the same time.")
        left = [k for k in pipeline.player_keys(tr) if not names.get(k, {}).get("ignore")]
        if len(left) < 2:
            raise HTTPException(400, "Keep at least two players.")
        pipeline.finish(folder, tr, names)
        db.update(m["id"], names=names)
    return public(db.match(m["id"]))


@app.get("/api/matches/{mid}/faces/{key}")
def face(m: Match, key: str):
    path = os.path.join(config.folder(m["id"]), "faces", key + ".jpg")
    if not re.fullmatch(r"[AB]\d{1,6}", key) or not os.path.exists(path):
        raise HTTPException(404, "No picture")
    return FileResponse(path, media_type="image/jpeg")


@app.get("/api/matches/{mid}/video")
def video(m: Match):
    path = _video(m)
    if not m["playable"]:
        path = os.path.join(config.folder(m["id"]), "play.mp4")
        if not os.path.exists(path):
            raise HTTPException(404, "This video cannot be played in the browser yet.")
    return FileResponse(path, media_type="video/mp4")


@app.get("/api/matches/{mid}/report.pdf")
def pdf(m: Match):
    with open(os.path.join(_ready(m), "result.json")) as f:
        data = report.build(m, json.load(f))
    name = re.sub(r"[^A-Za-z0-9]+", "-", f"{m['ours']} v {m['theirs']} {m['played']}").strip("-") or "report"
    return Response(data, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{name}.pdf"'})


app.mount("/", StaticFiles(directory=WEB, html=True), name="web")
