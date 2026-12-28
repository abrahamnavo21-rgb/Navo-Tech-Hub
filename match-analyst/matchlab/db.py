"""Accounts, sessions and matches in one SQLite file."""
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import time
from contextlib import contextmanager

from . import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS coach (id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, created REAL NOT NULL);
CREATE TABLE IF NOT EXISTS session (token TEXT PRIMARY KEY, coach INTEGER NOT NULL REFERENCES coach(id) ON DELETE CASCADE, expires REAL NOT NULL);
CREATE TABLE IF NOT EXISTS match (
  id TEXT PRIMARY KEY, coach INTEGER NOT NULL REFERENCES coach(id) ON DELETE CASCADE, created REAL NOT NULL,
  ours TEXT NOT NULL, theirs TEXT NOT NULL, played TEXT NOT NULL, sample INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL, bytes INTEGER NOT NULL DEFAULT 0, received INTEGER NOT NULL DEFAULT 0,
  width INTEGER, height INTEGER, seconds REAL, playable INTEGER NOT NULL DEFAULT 0,
  setup TEXT NOT NULL DEFAULT '{}', names TEXT NOT NULL DEFAULT '{}',
  stage TEXT NOT NULL DEFAULT '', progress REAL NOT NULL DEFAULT 0, seconds_left REAL, error TEXT, queued REAL);
CREATE INDEX IF NOT EXISTS match_coach ON match(coach, created);
"""
FIELDS = {"ours", "theirs", "played", "status", "bytes", "received", "width", "height", "seconds", "playable", "setup",
          "names", "stage", "progress", "seconds_left", "error", "queued"}
SESSION_DAYS = 30


@contextmanager
def connect():
    os.makedirs(config.DATA, exist_ok=True)
    con = sqlite3.connect(os.path.join(config.DATA, "matches.db"), timeout=20)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    try:
        with con:
            yield con
    finally:
        con.close()


def init():
    with connect() as con:
        con.execute("PRAGMA journal_mode = WAL")
        con.executescript(SCHEMA)


def _scrypt(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=2 ** 15, r=8, p=1, maxmem=2 ** 26).hex()


def add_coach(email, password):
    salt = secrets.token_bytes(16)
    try:
        with connect() as con:
            return con.execute("INSERT INTO coach (email, password, created) VALUES (?, ?, ?)",
                               (email, f"{salt.hex()}${_scrypt(password, salt)}", time.time())).lastrowid
    except sqlite3.IntegrityError:
        return None


def check_coach(email, password):
    with connect() as con:
        row = con.execute("SELECT id, password FROM coach WHERE email = ?", (email,)).fetchone()
    # Do the same work for an unknown address, so timing does not reveal who has an account.
    salt, digest = (row["password"] if row else "00" * 16 + "$" + "0" * 128).split("$")
    same = hmac.compare_digest(_scrypt(password, bytes.fromhex(salt)), digest)
    return row["id"] if row and same else None


def _hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def open_session(coach):
    token = secrets.token_urlsafe(32)
    with connect() as con:
        con.execute("DELETE FROM session WHERE expires < ?", (time.time(),))
        con.execute("INSERT INTO session VALUES (?, ?, ?)", (_hash(token), coach, time.time() + SESSION_DAYS * 86400))
    return token


def session_coach(token):
    with connect() as con:
        row = con.execute("SELECT coach.id, email FROM session JOIN coach ON coach.id = session.coach WHERE token = ? AND expires > ?",
                          (_hash(token), time.time())).fetchone()
    return dict(row) if row else None


def close_session(token):
    with connect() as con:
        con.execute("DELETE FROM session WHERE token = ?", (_hash(token),))


def delete_coach(coach):
    with connect() as con:
        con.execute("DELETE FROM coach WHERE id = ?", (coach,))


def _match(row):
    m = dict(row)
    m["setup"], m["names"] = json.loads(m["setup"]), json.loads(m["names"])
    m["sample"], m["playable"] = bool(m["sample"]), bool(m["playable"])
    return m


def add_match(coach, ours, theirs, played, size=0, sample=False):
    mid = secrets.token_hex(16)
    with connect() as con:
        con.execute("INSERT INTO match (id, coach, created, ours, theirs, played, sample, status, bytes) VALUES (?,?,?,?,?,?,?,?,?)",
                    (mid, coach, time.time(), ours, theirs, played, sample, "ready" if sample else "uploading", size))
    return mid


def match(mid, coach=None):
    with connect() as con:
        row = con.execute("SELECT * FROM match WHERE id = ?" + (" AND coach = ?" if coach is not None else ""),
                          (mid,) if coach is None else (mid, coach)).fetchone()
    return _match(row) if row else None


def matches(coach):
    with connect() as con:
        return [_match(r) for r in con.execute("SELECT * FROM match WHERE coach = ? ORDER BY created DESC", (coach,))]


def update(mid, **values):
    assert values.keys() <= FIELDS
    values = {k: json.dumps(v) if k in ("setup", "names") else v for k, v in values.items()}
    with connect() as con:
        con.execute(f"UPDATE match SET {', '.join(k + ' = ?' for k in values)} WHERE id = ?", (*values.values(), mid))


def move(mid, old, new, **values):
    """Changes status only if it is still one of `old`. Returns whether it did."""
    assert values.keys() <= FIELDS
    values = {k: json.dumps(v) if k in ("setup", "names") else v for k, v in values.items()}
    sets = "".join(f", {k} = ?" for k in values)
    with connect() as con:
        cur = con.execute(f"UPDATE match SET status = ?{sets} WHERE id = ? AND status IN ({','.join('?' * len(old))})",
                          (new, *values.values(), mid, *old))
        return cur.rowcount == 1


def delete_match(mid):
    with connect() as con:
        con.execute("DELETE FROM match WHERE id = ?", (mid,))


def next_queued():
    with connect() as con:
        row = con.execute("SELECT id FROM match WHERE status = 'queued' ORDER BY queued LIMIT 1").fetchone()
        return row["id"] if row else None


def requeue_running():
    with connect() as con:
        con.execute("UPDATE match SET status = 'queued' WHERE status = 'running'")
