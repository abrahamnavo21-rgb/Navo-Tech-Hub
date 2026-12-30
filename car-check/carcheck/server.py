"""The web service. Start with: uvicorn carcheck.server:app"""
import os
import re
import threading
import time
from collections import defaultdict, deque
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from typing import Annotated
from urllib.parse import quote

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool

from . import ai, config, db, forms, photos, report, rules, sample

WEB = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "web")
COOKIE = "car_session"
workers = ThreadPoolExecutor(3, thread_name_prefix="inspect")


@asynccontextmanager
async def lifespan(_):
    db.init()
    yield


app = FastAPI(title="Navo Car Check", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def guard(request: Request, call_next):
    # Browsers cannot add this header from another site without permission, which stops forged requests.
    if request.method not in ("GET", "HEAD") and request.headers.get("x-car-app") != "1":
        return JSONResponse({"detail": "Missing x-car-app header"}, 403)
    response = await call_next(request)
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "same-origin"
    response.headers["Cache-Control"] = "no-store" if request.url.path.startswith("/api/") else "no-cache"
    return response


# ---------- accounts ----------

_tries, _tries_lock = defaultdict(deque), threading.Lock()


def limit(key, most, seconds, text="Too many attempts. Wait a few minutes and try again."):
    now = time.time()
    with _tries_lock:
        q = _tries[key]
        while q and q[0] < now - seconds:
            q.popleft()
        if len(q) >= most:
            raise HTTPException(429, text)
        q.append(now)
        if len(_tries) > 10000:
            for k in [k for k, v in _tries.items() if not v or v[-1] < now - 86400]:
                del _tries[k]


class Login(BaseModel):
    email: forms.Email
    password: str = Field(max_length=200)


class Signup(Login):
    name: forms.Needed


class Password(BaseModel):
    password: str = Field(max_length=200)


def account(request: Request):
    token = request.cookies.get(COOKIE)
    who = db.session_account(token) if token else None
    if not who:
        raise HTTPException(401, "Please sign in.")
    return who


Account = Annotated[dict, Depends(account)]


def _enter(response, aid):
    response.set_cookie(COOKIE, db.open_session(aid), max_age=db.SESSION_DAYS * 86400, httponly=True, samesite="strict", secure=config.SECURE_COOKIE)


def _signup_open():
    return config.ALLOW_SIGNUP or not db.has_account()


def _public(a):
    return {k: a[k] for k in ("name", "email", "ai", "language")}


@app.get("/api/about")
def about():
    return {"signup": _signup_open(), "ai": config.AI, "max_photos": config.MAX_PHOTOS, "fuels": rules.FUELS, "gearboxes": rules.GEARBOXES, "levels": rules.LEVELS, "languages": rules.LANGUAGES,
            "photos": [{"key": k, "name": n, "hint": h, "required": r} for k, (n, h, r) in rules.PHOTOS.items()],
            "checks": [{"key": k, "group": g, "question": q, "required": r, "fuels": f} for k, (g, q, _, _, r, f) in rules.CHECKS.items()]}


@app.post("/api/signup")
def signup(body: Signup, request: Request, response: Response):
    limit(("signup", request.client.host), 10, 3600)
    if not _signup_open():
        raise HTTPException(403, "New accounts are closed. Ask the person who runs this service.")
    if len(body.password) < 10:
        raise HTTPException(400, "Use a password of at least 10 characters.")
    new = db.add_account(body.name, body.email, body.password)
    if new is None:
        raise HTTPException(400, "There is already an account with this email. Sign in instead.")
    _enter(response, new)
    return _public(db.account(new))


@app.post("/api/login")
def login(body: Login, request: Request, response: Response):
    limit(("login", body.email), 10, 600)
    limit(("login-ip", request.client.host), 60, 600)
    who = db.check_password(body.email, body.password)
    if who is None:
        raise HTTPException(401, "The email or password is not right.")
    _enter(response, who)
    return _public(db.account(who))


@app.post("/api/logout")
def logout(request: Request, response: Response):
    if token := request.cookies.get(COOKIE):
        db.close_session(token)
    response.delete_cookie(COOKIE)
    return {}


@app.get("/api/me")
def me(a: Account):
    return _public(a)


@app.put("/api/me")
def save_me(body: forms.Settings, a: Account):
    db.update_account(a["id"], body.name, body.ai, body.language)
    return _public(db.account(a["id"]))


@app.post("/api/me/delete")
def delete_me(body: Password, a: Account, response: Response):
    limit(("login", a["email"]), 10, 600)
    if db.check_password(a["email"], body.password) != a["id"]:
        raise HTTPException(400, "The password is not right.")
    db.delete_account(a["id"])
    response.delete_cookie(COOKIE)
    return {}


# ---------- cars ----------

def own_car(cid: int, a: Account):
    c = db.car(a["id"], cid)
    if c is None:
        raise HTTPException(404, "This car does not exist.")
    return c


Car = Annotated[dict, Depends(own_car)]


def view(a, cid):
    """The car as the web page sees it. Every change answers with this, so that the result on screen is never old."""
    c = db.car(a["id"], cid)
    if c is None:
        raise HTTPException(404, "This car does not exist.")
    for p in c["photos"]:
        del p["file"], p["car"]
    del c["run"], c["account"]
    return c


@app.get("/api/cars")
def list_cars(a: Account):
    return [{"id": c["id"], "sample": c["sample"], "running": c["running"], "created": c["created"], "details": c["details"],
             "result": {k: c["result"][k] for k in ("kind", "title", "score")}, "cover": next((p["id"] for p in c["photos"]), None)} for c in db.cars(a["id"])]


@app.post("/api/cars")
def new_car(body: forms.Details, a: Account):
    return view(a, db.add_car(a["id"], body.model_dump()))


@app.post("/api/sample")
def add_sample(a: Account):
    if any(c["sample"] for c in db.cars(a["id"])):
        raise HTTPException(400, "The sample car is already here.")
    return view(a, sample.add(a["id"]))


@app.get("/api/cars/{cid}")
def get_car(c: Car, a: Account):
    return view(a, c["id"])


@app.put("/api/cars/{cid}")
def save_car(body: forms.Details, c: Car, a: Account):
    db.save_details(c["id"], body.model_dump())
    return view(a, c["id"])


@app.delete("/api/cars/{cid}")
def delete_car(c: Car):
    db.delete_car(c["id"])
    return {}


@app.put("/api/cars/{cid}/checks/{key}")
def save_check(key: str, body: forms.Check, c: Car, a: Account):
    if key not in rules.CHECKS:
        raise HTTPException(404, "This check does not exist.")
    db.change(c["id"], "checks", lambda v: v.update({key: body.model_dump()}))
    return view(a, c["id"])


class Codes(BaseModel):
    codes: Annotated[str, Field(max_length=500)]


@app.put("/api/cars/{cid}/codes")
def save_codes(body: Codes, c: Car, a: Account):
    text = body.codes.strip().upper()
    if text and not rules.CODE.search(text):
        raise HTTPException(400, "A fault code is one letter and four digits, such as P0301.")
    db.save_codes(c["id"], text)
    return view(a, c["id"])


class Cost(BaseModel):
    key: str = Field(max_length=60)
    amount: forms.Money | None


@app.put("/api/cars/{cid}/cost")
def save_cost(body: Cost, c: Car, a: Account):
    if body.key not in {i["key"] for i in c["result"]["items"]}:
        raise HTTPException(409, "This fault is no longer in the list. Reload the page.")
    db.change(c["id"], "costs", lambda v: v.pop(body.key, None) if body.amount is None else v.update({body.key: body.amount}))
    return view(a, c["id"])


class Clear(BaseModel):
    key: str = Field(max_length=600)
    cleared: bool


@app.put("/api/cars/{cid}/flag")
def clear_flag(body: Clear, c: Car, a: Account):
    if body.key.startswith("check:") or body.key not in {f["key"] for f in c["result"]["flags"]}:
        raise HTTPException(409, "This question cannot be cleared here. Reload the page.")

    def edit(v):
        if body.cleared and body.key not in v:
            v.append(body.key)
        elif not body.cleared and body.key in v:
            v.remove(body.key)
    db.change(c["id"], "cleared", edit)
    return view(a, c["id"])


# ---------- photos ----------

async def upload(request: Request):
    data = bytearray()
    async for part in request.stream():
        data += part
        if len(data) > config.MAX_FILE:
            raise HTTPException(413, f"The photo is too big. The limit is {config.MAX_FILE // 1048576} MB.")
    try:
        return await run_in_threadpool(photos.prepare, bytes(data))
    except photos.PhotoError as e:
        raise HTTPException(415, str(e)) from None


@app.post("/api/cars/{cid}/photos/{slot}")
async def add_photo(slot: str, c: Car, a: Account, request: Request):
    if slot not in rules.PHOTOS:
        raise HTTPException(404, "This kind of photo does not exist.")
    jpeg, width, height = await upload(request)
    if await run_in_threadpool(db.add_photo, c["id"], slot, jpeg, width, height) is None:
        raise HTTPException(400, f"One car can have {config.MAX_PHOTOS} photos. Delete one first.")
    return await run_in_threadpool(view, a, c["id"])


def own_photo(pid: int, c: Car):
    for p in c["photos"]:
        if p["id"] == pid:
            return p
    raise HTTPException(404, "This photo does not exist.")


Photo = Annotated[dict, Depends(own_photo)]


@app.get("/api/cars/{cid}/photos/{pid}")
def get_photo(p: Photo):
    path = os.path.join(config.FILES, p["file"])
    if not os.path.exists(path):
        raise HTTPException(404, "The photo is no longer on the server.")
    return FileResponse(path, media_type="image/jpeg")


@app.delete("/api/cars/{cid}/photos/{pid}")
def delete_photo(p: Photo, a: Account):
    db.delete_photo(p)
    return view(a, p["car"])


class Looked(BaseModel):
    looked: bool


@app.put("/api/cars/{cid}/photos/{pid}/looked")
def looked(body: Looked, p: Photo, a: Account):
    db.look(p["id"], body.looked)
    return view(a, p["car"])


# ---------- findings ----------

@app.post("/api/cars/{cid}/findings")
def add_finding(body: forms.Finding, c: Car, a: Account):
    if body.photo is not None and body.photo not in {p["id"] for p in c["photos"]}:
        raise HTTPException(409, "This photo was removed. Reload the page.")
    db.add_finding(c["id"], {**body.model_dump(), "source": "person"})
    return view(a, c["id"])


def own_finding(fid: int, c: Car):
    for f in c["findings"]:
        if f["id"] == fid:
            return f
    raise HTTPException(404, "This finding was replaced or deleted. Reload the page.")


Finding = Annotated[dict, Depends(own_finding)]


@app.put("/api/cars/{cid}/findings/{fid}")
def judge(body: forms.Judge, f: Finding, a: Account):
    db.judge(f["id"], body.model_dump(exclude_none=True))
    return view(a, f["car"])


@app.delete("/api/cars/{cid}/findings/{fid}")
def delete_finding(f: Finding, a: Account):
    if f["source"] == "ai":
        raise HTTPException(400, "Mark it as wrong instead.")
    db.delete_finding(f["id"])
    return view(a, f["car"])


# ---------- inspection and report ----------

@app.post("/api/cars/{cid}/inspect")
def inspect(c: Car, a: Account):
    if not config.AI:
        raise HTTPException(400, "AI is not set up on this server.")
    if not a["ai"]:
        raise HTTPException(400, "AI is turned off in Settings.")
    if c["sample"]:
        raise HTTPException(400, "The sample car is a drawing. Add your own car to use the AI.")
    if not c["photos"]:
        raise HTTPException(400, "Add photos first.")
    if c["running"]:
        raise HTTPException(409, "The inspection is already running.")
    limit(("ai", a["id"]), 20, 3600, "You have started many inspections in the last hour. Wait a while and try again.")
    run = db.start_run(c["id"])
    if run is None:
        raise HTTPException(409, "The inspection is already running.")
    workers.submit(ai.run, a["id"], c["id"], run)
    return view(a, c["id"])


@app.get("/api/cars/{cid}/report.pdf")
def report_pdf(c: Car, a: Account):
    name = f"Inspection {c['details']['make']} {c['details']['model']}.pdf"
    plain = re.sub(r"[^A-Za-z0-9.]+", "-", name)
    return Response(report.build(a, c), media_type="application/pdf",
                    headers={"Content-Disposition": f"attachment; filename=\"{plain}\"; filename*=UTF-8''{quote(name, safe='')}"})


app.mount("/", StaticFiles(directory=WEB, html=True), name="web")
