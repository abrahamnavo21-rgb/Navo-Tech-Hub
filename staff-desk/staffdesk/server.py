"""The web service. Start with: uvicorn staffdesk.server:app"""
import os
import re
import threading
import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from typing import Annotated, Literal
from urllib.parse import quote

from fastapi import Depends, FastAPI, HTTPException, Request, Response
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field, field_validator
from starlette.concurrency import run_in_threadpool

from . import ai, answers, config, db, forms, mailer, reminders, report, rules, sample

WEB = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), "web")
COOKIE = "staff_session"


@asynccontextmanager
async def lifespan(_):
    db.init()
    clock = reminders.Clock()
    clock.start()
    yield
    clock.stop.set()
    await run_in_threadpool(clock.join, 10)


app = FastAPI(title="Navo Staff Desk", lifespan=lifespan, docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def guard(request: Request, call_next):
    # Browsers cannot add this header from another site without permission, which stops forged requests.
    if request.method not in ("GET", "HEAD") and request.headers.get("x-staff-app") != "1":
        return JSONResponse({"detail": "Missing x-staff-app header"}, 403)
    response = await call_next(request)
    response.headers["Content-Security-Policy"] = (
        "default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["Referrer-Policy"] = "same-origin"
    # Personal data is not left in the browser's cache on a shared computer.
    response.headers["Cache-Control"] = "no-store" if request.url.path.startswith("/api/") else "no-cache"
    return response


@app.exception_handler(ai.AIError)
async def ai_error(_, exc):
    return JSONResponse({"detail": str(exc)}, 502)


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

    @field_validator("email")
    @classmethod
    def filled(cls, v):
        if not v:
            raise ValueError("Enter your email address.")
        return v


class Signup(Login):
    name: forms.Name
    timezone: str = "UTC"


class Password(BaseModel):
    password: str = Field(max_length=200)


def business(request: Request):
    token = request.cookies.get(COOKIE)
    who = db.session_business(token) if token else None
    if not who:
        raise HTTPException(401, "Please sign in.")
    return who


Business = Annotated[dict, Depends(business)]


def _enter(response, bid):
    response.set_cookie(COOKIE, db.open_session(bid), max_age=db.SESSION_DAYS * 86400, httponly=True, samesite="strict", secure=config.SECURE_COOKIE)


def _signup_open():
    return config.ALLOW_SIGNUP or not db.has_business()


def _public(b):
    return {k: v for k, v in b.items() if k not in ("id", "created", "last_run")}


@app.get("/api/about")
def about():
    return {"signup": _signup_open(), "email": config.email_ready(), "ai": config.AI, "kinds": rules.KINDS, "contracts": rules.CONTRACTS}


@app.post("/api/signup")
def signup(body: Signup, request: Request, response: Response):
    limit(("signup", request.client.host), 10, 3600)
    if not _signup_open():
        raise HTTPException(403, "New accounts are closed. Ask the person who runs this service.")
    if len(body.password) < 10:
        raise HTTPException(400, "Use a password of at least 10 characters.")
    zone = body.timezone if body.timezone in forms.available_timezones() else "UTC"
    new = db.add_business(body.name, body.email, body.password, zone)
    if new is None:
        raise HTTPException(400, "There is already an account with this email. Sign in instead.")
    _enter(response, new)
    return _public(db.business(new))


@app.post("/api/login")
def login(body: Login, request: Request, response: Response):
    limit(("login", body.email), 10, 600)
    limit(("login-ip", request.client.host), 60, 600)
    who = db.check_password(body.email, body.password)
    if who is None:
        raise HTTPException(401, "The email or password is not right.")
    _enter(response, who)
    return _public(db.business(who))


@app.post("/api/logout")
def logout(request: Request, response: Response):
    if token := request.cookies.get(COOKIE):
        db.close_session(token)
    response.delete_cookie(COOKIE)
    return {}


@app.get("/api/me")
def me(b: Business):
    return _public(b)


@app.post("/api/me/delete")
def delete_me(body: Password, b: Business, response: Response):
    limit(("login", b["email"]), 10, 600)
    if db.check_password(b["email"], body.password) != b["id"]:
        raise HTTPException(400, "The password is not right.")
    db.delete_business(b["id"])
    response.delete_cookie(COOKIE)
    return {}


@app.put("/api/settings")
def save_settings(body: forms.Settings, b: Business):
    db.update_business(b["id"], **body.model_dump())
    return _public(db.business(b["id"]))


@app.post("/api/settings/test-email")
def test_email(b: Business):
    if not config.email_ready():
        raise HTTPException(400, "Email is not set up on this server.")
    if not b["manager_email"]:
        raise HTTPException(400, "Save an email address for the daily summary first.")
    limit(("test", b["id"]), 5, 3600)
    try:
        mailer.send(b["manager_email"], "Test from Navo Staff Desk", "Email is working. Renewal reminders can be sent.", b["name"])
    except mailer.MailError as e:
        raise HTTPException(502, str(e)) from None
    return {"to": b["manager_email"]}


# ---------- employees ----------

def own_employee(eid: int, b: Business):
    e = db.employee(b, eid)
    if e is None:
        raise HTTPException(404, "This employee does not exist.")
    return e


Employee = Annotated[dict, Depends(own_employee)]


@app.get("/api/staff")
def list_staff(b: Business):
    return db.staff(b)


@app.post("/api/staff")
def new_employee(body: forms.Employee, b: Business):
    return db.employee(b, db.add_employee(b["id"], body.model_dump()))


@app.get("/api/staff.csv")
def staff_csv(b: Business):
    return Response(report.staff_csv(db.staff(b)), media_type="text/csv; charset=utf-8", headers={"Content-Disposition": 'attachment; filename="staff.csv"'})


@app.get("/api/staff/{eid}")
def get_employee(e: Employee):
    return e


@app.put("/api/staff/{eid}")
def save_employee(body: forms.Employee, e: Employee, b: Business):
    db.update_employee(e["id"], body.model_dump())
    return db.employee(b, e["id"])


@app.delete("/api/staff/{eid}")
def delete_employee(e: Employee):
    db.delete_employees([e["id"]])
    return {}


def _attachment(name, kind="attachment"):
    plain = re.sub(r"[^A-Za-z0-9.]+", "-", name)
    return {"Content-Disposition": f"{kind}; filename=\"{plain}\"; filename*=UTF-8''{quote(name, safe='')}"}


@app.get("/api/staff/{eid}/record.pdf")
def record(e: Employee, b: Business):
    return Response(report.record_pdf(b, e), media_type="application/pdf", headers=_attachment(f"Employee record {e['name']}.pdf"))


@app.post("/api/sample")
def add_sample(b: Business):
    if any(e["sample"] for e in db.staff(b)):
        raise HTTPException(400, "The sample staff are already here.")
    sample.add(b)
    return {}


@app.delete("/api/sample")
def remove_sample(b: Business):
    db.delete_employees([e["id"] for e in db.staff(b) if e["sample"]])
    return {}


# ---------- documents ----------

class NewDocument(forms.Document):
    replaces: int | None = None


def own_document(did: int, b: Business):
    d = db.document(b["id"], did)
    if d is None:
        raise HTTPException(404, "This document does not exist.")
    return d


Document = Annotated[dict, Depends(own_document)]


@app.post("/api/staff/{eid}/documents")
def new_document(body: NewDocument, e: Employee):
    if body.replaces is not None and body.replaces not in {d["id"] for d in e["documents"]}:
        raise HTTPException(409, "The document you are renewing was already renewed or deleted. Reload the page.")
    return {"id": db.add_document(e["id"], body.model_dump(exclude={"replaces"}), body.replaces)}


@app.put("/api/documents/{did}")
def save_document(body: forms.Document, d: Document):
    db.update_document(d["id"], body.model_dump())
    return {"id": d["id"]}


@app.delete("/api/documents/{did}")
def delete_document(d: Document):
    db.delete_document(d)
    return {}


SUFFIX = {"application/pdf": "pdf", "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp"}


async def upload(request: Request):
    """The raw file, with its type taken from its content, not from what the browser says."""
    data = bytearray()
    async for part in request.stream():
        data += part
        if len(data) > config.MAX_FILE:
            raise HTTPException(413, f"The file is too big. The limit is {config.MAX_FILE // 1048576} MB.")
    head = bytes(data[:16])
    mime = ("application/pdf" if head.startswith(b"%PDF-") else "image/jpeg" if head.startswith(b"\xff\xd8\xff")
            else "image/png" if head.startswith(b"\x89PNG\r\n\x1a\n") else "image/webp" if head[:4] == b"RIFF" and head[8:12] == b"WEBP" else None)
    if mime is None:
        raise HTTPException(415, "Use a PDF, JPG, PNG or WebP file.")
    return bytes(data), mime


@app.put("/api/documents/{did}/file")
async def put_file(d: Document, request: Request):
    data, mime = await upload(request)
    await run_in_threadpool(db.save_file, d, data, mime)
    return {}


@app.get("/api/documents/{did}/file")
def get_file(d: Document):
    if not d["file"]:
        raise HTTPException(404, "This document has no scan.")
    path = os.path.join(config.FILES, d["file"])
    if not os.path.exists(path):
        raise HTTPException(404, "The scan is no longer on the server.")
    return FileResponse(path, media_type=d["mime"], headers=_attachment(f"{d['employee_name']} {rules.title(d)}.{SUFFIX[d['mime']]}", "inline"))


@app.delete("/api/documents/{did}/file")
def delete_file(d: Document):
    db.remove_file(d)
    return {}


# ---------- reminders ----------

def _mail_limit(b):
    limit(("mail", b["id"]), 60, 3600, "You have sent many reminders in the last hour. Wait a while and try again.")


@app.get("/api/reminders")
def list_reminders(b: Business):
    return reminders.recent(b)


@app.post("/api/reminders/run")
def run_reminders(b: Business):
    limit(("run", b["id"]), 10, 600)
    return reminders.run(b)


@app.get("/api/staff/{eid}/reminder")
def draft_reminder(e: Employee, b: Business, document: int | None = None):
    docs = [d for d in e["documents"] if d["id"] == document] or reminders._needs(e)
    if not docs:
        raise HTTPException(400, "This employee has nothing to renew now.")
    return reminders.employee_message(b, e, docs)


@app.post("/api/staff/{eid}/reminder")
def send_reminder(body: forms.Message, e: Employee, b: Business):
    _mail_limit(b)
    if e["status"] != "active":
        raise HTTPException(400, "This person no longer works here.")
    rid, status = reminders.send_manual(b, e, body.model_dump())
    return {"id": rid, "status": status, "error": (reminders.get(b, rid) or {}).get("error")}


@app.post("/api/reminders/{rid}/{action}")
def act_on_reminder(rid: int, action: Literal["send", "done", "cancel"], b: Business):
    if reminders.get(b, rid) is None:
        raise HTTPException(404, "This reminder does not exist.")
    if action == "send":
        _mail_limit(b)
        status = reminders.deliver(b, rid)
        return {"status": status, "error": (reminders.get(b, rid) or {}).get("error")}
    if not (reminders.mark_done if action == "done" else reminders.cancel)(b, rid):
        raise HTTPException(409, "This reminder has already changed. Reload the page.")
    return {"status": "sent" if action == "done" else "cancelled"}


# ---------- AI ----------

def ai_business(b: Business):
    if not config.AI:
        raise HTTPException(400, "AI is not set up on this server.")
    if not b["ai"]:
        raise HTTPException(400, "AI is turned off in Settings.")
    limit(("ai", b["id"]), 60, 3600, "You have used the AI a lot in the last hour. Wait a while and try again.")
    return b


AIBusiness = Annotated[dict, Depends(ai_business)]


@app.post("/api/ai/document")
async def ai_document(b: AIBusiness, request: Request):
    data, mime = await upload(request)
    return await run_in_threadpool(ai.read_document, data, mime)


@app.post("/api/ai/employee")
async def ai_employee(b: AIBusiness, request: Request):
    data, mime = await upload(request)
    return await run_in_threadpool(ai.read_employee, None, data, mime)


class Notes(BaseModel):
    text: str = Field(min_length=1, max_length=30000)


@app.post("/api/ai/employee-notes")
def ai_employee_notes(body: Notes, b: AIBusiness):
    return ai.read_employee(body.text)


class Rewrite(BaseModel):
    message: forms.Message
    wish: str = Field(min_length=1, max_length=500)


@app.post("/api/staff/{eid}/reminder/rewrite")
def rewrite(body: Rewrite, e: Employee, b: AIBusiness):
    return ai.write_reminder(b, e, body.message.model_dump(), body.wish)


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(min_length=1, max_length=8000)


class Chat(BaseModel):
    messages: list[Turn] = Field(min_length=1, max_length=40)

    @field_validator("messages")
    @classmethod
    def order(cls, v):
        if v[0].role != "user" or v[-1].role != "user":
            raise ValueError("The conversation must start and end with a question.")
        return v


@app.post("/api/chat")
def chat(body: Chat, b: Business):
    """Uses AI when it can, otherwise the ready-made answers. `ai` says which one replied."""
    staff, note = db.staff(b), None
    if config.AI and b["ai"]:
        ai_business(b)
        try:
            return {**ai.chat(b, staff, [m.model_dump() for m in body.messages]), "ai": True}
        except ai.AIError as e:
            note = str(e)
    return {"reply": answers.answer(body.messages[-1].content, staff), "proposals": [], "ai": False, "note": note}


app.mount("/", StaticFiles(directory=WEB, html=True), name="web")
