import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import time
import uuid
from contextlib import contextmanager

from .config import DATA

SCHEMA = """
CREATE TABLE IF NOT EXISTS users(id TEXT PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, pw TEXT NOT NULL, created REAL);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE, expires REAL);
CREATE TABLE IF NOT EXISTS matches(
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title TEXT, team TEXT, opponent TEXT, match_date TEXT,
  status TEXT NOT NULL, progress REAL DEFAULT 0, message TEXT DEFAULT '', error TEXT DEFAULT '',
  file TEXT, info TEXT, setup TEXT, edits TEXT DEFAULT '{}', created REAL, started REAL);
CREATE INDEX IF NOT EXISTS by_user ON matches(user_id, created);
"""
SESSION_DAYS = 30


@contextmanager
def connect():
    DATA.mkdir(parents=True, exist_ok=True)
    c = sqlite3.connect(DATA / "app.db", timeout=20)
    c.row_factory = sqlite3.Row
    c.execute("PRAGMA foreign_keys=ON")
    c.execute("PRAGMA journal_mode=WAL")
    try:
        with c:
            yield c
    finally:
        c.close()


def init():
    with connect() as c:
        c.executescript(SCHEMA)


def hash_pw(pw, salt=None):
    salt = salt or os.urandom(16)
    return salt.hex() + ":" + hashlib.scrypt(pw.encode(), salt=salt, n=2 ** 14, r=8, p=1).hex()


DUMMY = hash_pw("nobody")


def add_user(email, name, pw):
    uid = uuid.uuid4().hex
    try:
        with connect() as c:
            c.execute("INSERT INTO users VALUES(?,?,?,?,?)", (uid, email, name, hash_pw(pw), time.time()))
    except sqlite3.IntegrityError:
        return None
    return uid


def check_login(email, pw):
    with connect() as c:
        u = c.execute("SELECT * FROM users WHERE email=?", (email,)).fetchone()
    stored = u["pw"] if u else DUMMY                       # same work either way
    good = hmac.compare_digest(stored, hash_pw(pw, bytes.fromhex(stored.split(":")[0])))
    return u["id"] if u and good else None


def _tok(t):
    return hashlib.sha256(t.encode()).hexdigest()


def open_session(uid):
    token = secrets.token_urlsafe(32)
    with connect() as c:
        c.execute("DELETE FROM sessions WHERE expires<?", (time.time(),))
        c.execute("INSERT INTO sessions VALUES(?,?,?)", (_tok(token), uid, time.time() + SESSION_DAYS * 86400))
    return token


def close_session(token):
    with connect() as c:
        c.execute("DELETE FROM sessions WHERE token=?", (_tok(token),))


def session_user(token):
    if not token:
        return None
    with connect() as c:
        u = c.execute("SELECT u.id, u.email, u.name FROM sessions s JOIN users u ON u.id=s.user_id WHERE token=? AND expires>?",
                      (_tok(token), time.time())).fetchone()
    return dict(u) if u else None


def folder(mid):
    return DATA / "matches" / uuid.UUID(mid).hex


def add_match(uid, **f):
    mid = uuid.uuid4().hex
    with connect() as c:
        c.execute("INSERT INTO matches(id,user_id,title,team,opponent,match_date,status,created) VALUES(?,?,?,?,?,?,'uploading',?)",
                  (mid, uid, f["title"], f["team"], f["opponent"], f["match_date"], time.time()))
    return mid


def _row(r):
    d = dict(r)
    for k in ("info", "setup", "edits"):
        d[k] = json.loads(d[k]) if d[k] else None
    return d


def match(mid, uid=None):
    with connect() as c:
        r = c.execute("SELECT * FROM matches WHERE id=? AND (? IS NULL OR user_id=?)", (mid, uid, uid)).fetchone()
    return _row(r) if r else None


def matches(uid):
    with connect() as c:
        return [_row(r) for r in c.execute("SELECT * FROM matches WHERE user_id=? ORDER BY created DESC", (uid,))]


def update(mid, only_if=None, **f):
    """Set columns; with only_if, just when the status is one of those. -> changed?"""
    f = {k: json.dumps(v) if isinstance(v, (dict, list)) else v for k, v in f.items()}
    sql = f"UPDATE matches SET {','.join(k + '=?' for k in f)} WHERE id=?"
    args = [*f.values(), mid]
    if only_if:
        sql += f" AND status IN ({','.join('?' * len(only_if))})"
        args += only_if
    with connect() as c:
        return c.execute(sql, args).rowcount > 0


def remove(mid):
    with connect() as c:
        c.execute("DELETE FROM matches WHERE id=?", (mid,))


def claim():
    """Next job for the worker, marked as taken in the same step."""
    with connect() as c:
        c.execute("BEGIN IMMEDIATE")
        r = c.execute("SELECT * FROM matches WHERE status IN ('uploaded','queued') "
                      "ORDER BY status='queued', started, created LIMIT 1").fetchone()
        if not r:
            return None
        new = "preparing" if r["status"] == "uploaded" else "processing"
        c.execute("UPDATE matches SET status=?, progress=0 WHERE id=?", (new, r["id"]))
    return dict(_row(r), status=new)


def requeue_interrupted():
    with connect() as c:
        c.execute("UPDATE matches SET status='uploaded' WHERE status='preparing'")
        c.execute("UPDATE matches SET status='queued' WHERE status='processing'")
