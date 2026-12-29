"""Accounts, employees, documents and reminders in one SQLite file. Scans are files beside it."""
import hashlib
import hmac
import json
import os
import secrets
import sqlite3
import time
from contextlib import contextmanager

from . import config, rules

SCHEMA = """
CREATE TABLE IF NOT EXISTS business (
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, created REAL NOT NULL,
  name TEXT NOT NULL, timezone TEXT NOT NULL, manager_email TEXT NOT NULL, remind_days TEXT NOT NULL,
  send_hour INTEGER NOT NULL DEFAULT 8, to_employee INTEGER NOT NULL DEFAULT 1, to_manager INTEGER NOT NULL DEFAULT 1,
  required TEXT NOT NULL, ai INTEGER NOT NULL DEFAULT 1, last_run TEXT);
CREATE TABLE IF NOT EXISTS session (token TEXT PRIMARY KEY, business INTEGER NOT NULL REFERENCES business(id) ON DELETE CASCADE, expires REAL NOT NULL);
CREATE TABLE IF NOT EXISTS employee (
  id INTEGER PRIMARY KEY AUTOINCREMENT, business INTEGER NOT NULL REFERENCES business(id) ON DELETE CASCADE, created REAL NOT NULL,
  name TEXT NOT NULL, email TEXT NOT NULL, phone TEXT NOT NULL, job TEXT NOT NULL, department TEXT NOT NULL, contract TEXT NOT NULL,
  started TEXT, born TEXT, address TEXT NOT NULL, emergency TEXT NOT NULL, notes TEXT NOT NULL, status TEXT NOT NULL,
  sample INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS employee_business ON employee(business);
CREATE TABLE IF NOT EXISTS document (
  id INTEGER PRIMARY KEY AUTOINCREMENT, employee INTEGER NOT NULL REFERENCES employee(id) ON DELETE CASCADE, created REAL NOT NULL,
  kind TEXT NOT NULL, label TEXT NOT NULL, number TEXT NOT NULL, issued TEXT, expires TEXT, notes TEXT NOT NULL,
  current INTEGER NOT NULL DEFAULT 1, file TEXT, mime TEXT);
CREATE INDEX IF NOT EXISTS document_employee ON document(employee);
CREATE TABLE IF NOT EXISTS reminder (
  id INTEGER PRIMARY KEY AUTOINCREMENT, business INTEGER NOT NULL REFERENCES business(id) ON DELETE CASCADE,
  employee INTEGER REFERENCES employee(id) ON DELETE CASCADE, created REAL NOT NULL, auto INTEGER NOT NULL,
  subject TEXT NOT NULL, body TEXT NOT NULL, recipient TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'waiting', error TEXT, tries INTEGER NOT NULL DEFAULT 0, tried REAL);
CREATE INDEX IF NOT EXISTS reminder_business ON reminder(business, created);
-- One row per document in a reminder. The unique rule is what stops a reminder from being sent twice.
CREATE TABLE IF NOT EXISTS reminder_item (
  reminder INTEGER NOT NULL REFERENCES reminder(id) ON DELETE CASCADE, document INTEGER NOT NULL REFERENCES document(id) ON DELETE CASCADE,
  expires TEXT, audience TEXT NOT NULL, stage INTEGER, UNIQUE (document, expires, audience, stage));
CREATE INDEX IF NOT EXISTS reminder_item_reminder ON reminder_item(reminder);
"""
SESSION_DAYS = 14


@contextmanager
def connect():
    con = sqlite3.connect(os.path.join(config.DATA, "staff.db"), timeout=20)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    con.execute("PRAGMA secure_delete = ON")      # deleted personal data is overwritten, not just unlinked
    try:
        with con:
            yield con
    finally:
        con.close()


def init():
    os.makedirs(config.FILES, mode=0o700, exist_ok=True)
    os.chmod(config.DATA, 0o700)
    with connect() as con:
        con.executescript(SCHEMA)


# ---------- accounts ----------

def _scrypt(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=2 ** 15, r=8, p=1, maxmem=2 ** 26).hex()


def _pack(password):
    salt = secrets.token_bytes(16)
    return f"{salt.hex()}${_scrypt(password, salt)}"


def has_business():
    with connect() as con:
        return con.execute("SELECT 1 FROM business LIMIT 1").fetchone() is not None


def add_business(name, email, password, timezone):
    try:
        with connect() as con:
            return con.execute(
                "INSERT INTO business (email, password, created, name, timezone, manager_email, remind_days, required) VALUES (?,?,?,?,?,?,?,?)",
                (email, _pack(password), time.time(), name, timezone, email, json.dumps(rules.REMIND_DAYS),
                 json.dumps(["national_id", "contract"]))).lastrowid
    except sqlite3.IntegrityError:
        return None


def check_password(email, password):
    with connect() as con:
        row = con.execute("SELECT id, password FROM business WHERE email = ?", (email,)).fetchone()
    # Do the same work for an unknown address, so timing does not reveal who has an account.
    salt, digest = (row["password"] if row else "00" * 16 + "$" + "0" * 128).split("$")
    same = hmac.compare_digest(_scrypt(password, bytes.fromhex(salt)), digest)
    return row["id"] if row and same else None


def set_password(email, password):
    """Also signs the account out everywhere."""
    with connect() as con:
        row = con.execute("UPDATE business SET password = ? WHERE email = ? RETURNING id", (_pack(password), email)).fetchone()
        if row:
            con.execute("DELETE FROM session WHERE business = ?", (row["id"],))
        return row is not None


def _hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def open_session(business):
    token = secrets.token_urlsafe(32)
    with connect() as con:
        con.execute("DELETE FROM session WHERE expires < ?", (time.time(),))
        con.execute("INSERT INTO session VALUES (?, ?, ?)", (_hash(token), business, time.time() + SESSION_DAYS * 86400))
    return token


def close_session(token):
    with connect() as con:
        con.execute("DELETE FROM session WHERE token = ?", (_hash(token),))


def _business(row):
    b = dict(row)
    del b["password"]
    b["remind_days"], b["required"] = json.loads(b["remind_days"]), json.loads(b["required"])
    for k in ("to_employee", "to_manager", "ai"):
        b[k] = bool(b[k])
    return b


def session_business(token):
    with connect() as con:
        row = con.execute("SELECT business.* FROM session JOIN business ON business.id = session.business WHERE token = ? AND expires > ?",
                          (_hash(token), time.time())).fetchone()
    return _business(row) if row else None


def business(bid):
    with connect() as con:
        row = con.execute("SELECT * FROM business WHERE id = ?", (bid,)).fetchone()
    return _business(row) if row else None


def businesses():
    with connect() as con:
        return [_business(r) for r in con.execute("SELECT * FROM business")]


def update_business(bid, **values):
    values = {k: json.dumps(v) if isinstance(v, list) else v for k, v in values.items()}
    with connect() as con:
        con.execute(f"UPDATE business SET {', '.join(k + ' = ?' for k in values)} WHERE id = ?", (*values.values(), bid))


# ---------- employees and documents ----------

def _insert(con, table, values):
    return con.execute(f"INSERT INTO {table} ({', '.join(values)}) VALUES ({', '.join('?' * len(values))})", tuple(values.values())).lastrowid


def _update(con, table, row_id, values):
    con.execute(f"UPDATE {table} SET {', '.join(k + ' = ?' for k in values)} WHERE id = ?", (*values.values(), row_id))


def view(b, employees, documents):
    """Adds each document's status, and each employee's documents and missing documents."""
    on = rules.today(b)
    out = {}
    for e in employees:
        e = dict(e)
        e["sample"] = bool(e["sample"])
        e["documents"], e["history"] = [], []
        out[e["id"]] = e
    for d in documents:
        d = dict(d)
        d["title"], d["has_file"] = rules.title(d), d.pop("file") is not None
        d["days_left"], d["status"] = rules.days_left(d["expires"], on), rules.status(d["expires"], on, b["remind_days"])
        out[d["employee"]]["documents" if d["current"] else "history"].append(d)
    for e in out.values():
        e["documents"].sort(key=lambda d: (d["expires"] or "9999", d["title"]))
        e["missing"] = [k for k in b["required"] if k not in {d["kind"] for d in e["documents"]}]
    return list(out.values())


def staff(b):
    with connect() as con:
        people = con.execute("SELECT * FROM employee WHERE business = ? ORDER BY name COLLATE NOCASE", (b["id"],)).fetchall()
        docs = con.execute("SELECT document.* FROM document JOIN employee ON employee.id = employee WHERE business = ? ORDER BY document.id DESC",
                           (b["id"],)).fetchall()
    return view(b, people, docs)


def employee(b, eid):
    with connect() as con:
        people = con.execute("SELECT * FROM employee WHERE business = ? AND id = ?", (b["id"], eid)).fetchall()
        docs = con.execute("SELECT * FROM document WHERE employee = ? ORDER BY id DESC", (eid,)).fetchall() if people else []
    return view(b, people, docs)[0] if people else None


def add_employee(bid, values, sample=False):
    with connect() as con:
        return _insert(con, "employee", {**values, "business": bid, "created": time.time(), "sample": int(sample)})


def update_employee(eid, values):
    with connect() as con:
        _update(con, "employee", eid, values)


def delete_employees(ids):
    with connect() as con:
        files = [r["file"] for i in ids for r in con.execute("SELECT file FROM document WHERE employee = ?", (i,))]
        con.executemany("DELETE FROM employee WHERE id = ?", [(i,) for i in ids])
    erase(files)


def delete_business(bid):
    with connect() as con:
        files = [r["file"] for r in con.execute("SELECT file FROM document JOIN employee ON employee.id = employee WHERE business = ?", (bid,))]
        con.execute("DELETE FROM business WHERE id = ?", (bid,))
    erase(files)


def document(bid, did):
    """The raw row, with its file name on disk."""
    with connect() as con:
        row = con.execute("SELECT document.*, employee.name AS employee_name FROM document JOIN employee ON employee.id = employee "
                          "WHERE document.id = ? AND business = ?", (did, bid)).fetchone()
    return dict(row) if row else None


def add_document(eid, values, replaces=None):
    """`replaces` is the document this one renews. That one moves to the history."""
    with connect() as con:
        if replaces is not None:
            con.execute("UPDATE document SET current = 0 WHERE id = ? AND employee = ?", (replaces, eid))
        return _insert(con, "document", {**values, "employee": eid, "created": time.time()})


def update_document(did, values):
    with connect() as con:
        _update(con, "document", did, values)


def delete_document(doc):
    with connect() as con:
        con.execute("DELETE FROM document WHERE id = ?", (doc["id"],))
    erase([doc["file"]])


# ---------- scans ----------

def save_file(doc, data, mime):
    name = secrets.token_hex(16)
    fd = os.open(os.path.join(config.FILES, name), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(data)
    update_document(doc["id"], {"file": name, "mime": mime})
    erase([doc["file"]])


def remove_file(doc):
    update_document(doc["id"], {"file": None, "mime": None})
    erase([doc["file"]])


def erase(names):
    for name in names:
        if name:
            try:
                os.remove(os.path.join(config.FILES, name))
            except FileNotFoundError:
                pass
