"""Accounts, cars, photos and findings in one SQLite file. Photos are files beside it."""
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
CREATE TABLE IF NOT EXISTS account (
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, password TEXT NOT NULL, created REAL NOT NULL, name TEXT NOT NULL, ai INTEGER NOT NULL DEFAULT 1,
  language TEXT NOT NULL DEFAULT 'English');
CREATE TABLE IF NOT EXISTS session (token TEXT PRIMARY KEY, account INTEGER NOT NULL REFERENCES account(id) ON DELETE CASCADE, expires REAL NOT NULL);
-- details, checks, costs, cleared and reading hold JSON. `run` names the AI inspection that is under way.
CREATE TABLE IF NOT EXISTS car (
  id INTEGER PRIMARY KEY AUTOINCREMENT, account INTEGER NOT NULL REFERENCES account(id) ON DELETE CASCADE, created REAL NOT NULL,
  details TEXT NOT NULL, checks TEXT NOT NULL DEFAULT '{}', codes TEXT NOT NULL DEFAULT '', costs TEXT NOT NULL DEFAULT '{}',
  cleared TEXT NOT NULL DEFAULT '[]', reading TEXT, inspected REAL, run TEXT, error TEXT, sample INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS car_account ON car(account);
-- looked: NULL (nobody yet), 'ai' or 'person'
CREATE TABLE IF NOT EXISTS photo (
  id INTEGER PRIMARY KEY AUTOINCREMENT, car INTEGER NOT NULL REFERENCES car(id) ON DELETE CASCADE, slot TEXT NOT NULL, file TEXT NOT NULL,
  width INTEGER NOT NULL, height INTEGER NOT NULL, looked TEXT, usable INTEGER NOT NULL DEFAULT 0, problem TEXT NOT NULL DEFAULT '');
CREATE INDEX IF NOT EXISTS photo_car ON photo(car);
-- box: [left, top, right, bottom] in pixels of the photo. sure = 0: the AI wants a person to look.
CREATE TABLE IF NOT EXISTS finding (
  id INTEGER PRIMARY KEY AUTOINCREMENT, car INTEGER NOT NULL REFERENCES car(id) ON DELETE CASCADE, photo INTEGER REFERENCES photo(id) ON DELETE SET NULL,
  part TEXT NOT NULL, issue TEXT NOT NULL, advice TEXT NOT NULL, level TEXT NOT NULL, box TEXT, source TEXT NOT NULL,
  sure INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'open');
CREATE INDEX IF NOT EXISTS finding_car ON finding(car);
"""
SESSION_DAYS = 14
JSON = ("details", "checks", "costs", "cleared", "reading")


@contextmanager
def connect():
    con = sqlite3.connect(os.path.join(config.DATA, "cars.db"), timeout=20)
    con.row_factory = sqlite3.Row
    con.execute("PRAGMA foreign_keys = ON")
    con.execute("PRAGMA secure_delete = ON")      # deleted data is overwritten, not just unlinked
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
        if "language" not in {r["name"] for r in con.execute("PRAGMA table_info(account)")}:
            con.execute("ALTER TABLE account ADD COLUMN language TEXT NOT NULL DEFAULT 'English'")
        # An inspection that was under way when the program stopped will not finish.
        con.execute("UPDATE car SET run = NULL, error = 'The inspection was interrupted. Start it again.' WHERE run IS NOT NULL")


# ---------- accounts ----------

def _scrypt(password, salt):
    return hashlib.scrypt(password.encode(), salt=salt, n=2 ** 15, r=8, p=1, maxmem=2 ** 26).hex()


def _pack(password):
    salt = secrets.token_bytes(16)
    return f"{salt.hex()}${_scrypt(password, salt)}"


def has_account():
    with connect() as con:
        return con.execute("SELECT 1 FROM account LIMIT 1").fetchone() is not None


def add_account(name, email, password):
    try:
        with connect() as con:
            return con.execute("INSERT INTO account (email, password, created, name) VALUES (?,?,?,?)", (email, _pack(password), time.time(), name)).lastrowid
    except sqlite3.IntegrityError:
        return None


def check_password(email, password):
    with connect() as con:
        row = con.execute("SELECT id, password FROM account WHERE email = ?", (email,)).fetchone()
    # Do the same work for an unknown address, so timing does not reveal who has an account.
    salt, digest = (row["password"] if row else "00" * 16 + "$" + "0" * 128).split("$")
    same = hmac.compare_digest(_scrypt(password, bytes.fromhex(salt)), digest)
    return row["id"] if row and same else None


def set_password(email, password):
    """Also signs the account out everywhere."""
    with connect() as con:
        row = con.execute("UPDATE account SET password = ? WHERE email = ? RETURNING id", (_pack(password), email)).fetchone()
        if row:
            con.execute("DELETE FROM session WHERE account = ?", (row["id"],))
        return row is not None


def _hash(token):
    return hashlib.sha256(token.encode()).hexdigest()


def open_session(account):
    token = secrets.token_urlsafe(32)
    with connect() as con:
        con.execute("DELETE FROM session WHERE expires < ?", (time.time(),))
        con.execute("INSERT INTO session VALUES (?, ?, ?)", (_hash(token), account, time.time() + SESSION_DAYS * 86400))
    return token


def close_session(token):
    with connect() as con:
        con.execute("DELETE FROM session WHERE token = ?", (_hash(token),))


def _account(row):
    a = dict(row)
    del a["password"]
    a["ai"] = bool(a["ai"])
    return a


def session_account(token):
    with connect() as con:
        row = con.execute("SELECT account.* FROM session JOIN account ON account.id = session.account WHERE token = ? AND expires > ?",
                          (_hash(token), time.time())).fetchone()
    return _account(row) if row else None


def account(aid):
    with connect() as con:
        return _account(con.execute("SELECT * FROM account WHERE id = ?", (aid,)).fetchone())


def update_account(aid, name, ai, language):
    with connect() as con:
        con.execute("UPDATE account SET name = ?, ai = ?, language = ? WHERE id = ?", (name, int(ai), language, aid))


def delete_account(aid):
    with connect() as con:
        files = [r["file"] for r in con.execute("SELECT file FROM photo JOIN car ON car.id = car WHERE account = ?", (aid,))]
        con.execute("DELETE FROM account WHERE id = ?", (aid,))
    erase(files)


# ---------- cars ----------

def _car(con, row):
    c = dict(row)
    for k in JSON:
        c[k] = json.loads(c[k]) if c[k] else None
    c["sample"], c["running"] = bool(c["sample"]), c["run"] is not None
    order = list(rules.PHOTOS)
    c["photos"] = sorted(({**dict(p), "usable": bool(p["usable"])} for p in con.execute("SELECT * FROM photo WHERE car = ? ORDER BY id", (c["id"],))),
                         key=lambda p: order.index(p["slot"]))
    c["findings"] = [{**dict(f), "box": json.loads(f["box"]) if f["box"] else None, "sure": bool(f["sure"])}
                     for f in con.execute("SELECT * FROM finding WHERE car = ? ORDER BY id", (c["id"],))]
    c["findings"].sort(key=lambda f: list(rules.LEVELS).index(f["level"]))
    c["result"] = rules.result(c)
    return c


def cars(aid):
    with connect() as con:
        return [_car(con, r) for r in con.execute("SELECT * FROM car WHERE account = ? ORDER BY id DESC", (aid,)).fetchall()]


def car(aid, cid):
    with connect() as con:
        row = con.execute("SELECT * FROM car WHERE account = ? AND id = ?", (aid, cid)).fetchone()
        return _car(con, row) if row else None


def add_car(aid, details, sample=False):
    with connect() as con:
        return con.execute("INSERT INTO car (account, created, details, sample) VALUES (?,?,?,?)", (aid, time.time(), json.dumps(details), int(sample))).lastrowid


def save_details(cid, details):
    with connect() as con:
        con.execute("UPDATE car SET details = ? WHERE id = ?", (json.dumps(details), cid))


def save_codes(cid, codes):
    with connect() as con:
        con.execute("UPDATE car SET codes = ? WHERE id = ?", (codes, cid))


def change(cid, column, edit):
    """Edits one JSON column in place, safely when two changes arrive together."""
    assert column in JSON
    with connect() as con:
        con.execute("BEGIN IMMEDIATE")
        value = json.loads(con.execute(f"SELECT {column} FROM car WHERE id = ?", (cid,)).fetchone()[0])
        edit(value)
        con.execute(f"UPDATE car SET {column} = ? WHERE id = ?", (json.dumps(value), cid))


def delete_car(cid):
    with connect() as con:
        files = [r["file"] for r in con.execute("SELECT file FROM photo WHERE car = ?", (cid,))]
        con.execute("DELETE FROM car WHERE id = ?", (cid,))
    erase(files)


# ---------- photos ----------

def add_photo(cid, slot, data, width, height):
    """A new photo takes the place of the old one, except under "Anything else". Returns None when the car has too many."""
    name = secrets.token_hex(16)
    fd = os.open(os.path.join(config.FILES, name), os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
    with os.fdopen(fd, "wb") as f:
        f.write(data)
    old, new = [], None
    try:
        with connect() as con:
            con.execute("BEGIN IMMEDIATE")
            if slot != "extra":
                old = con.execute("SELECT * FROM photo WHERE car = ? AND slot = ?", (cid, slot)).fetchall()
                for p in old:
                    _drop(con, p["id"])
            if con.execute("SELECT count(*) FROM photo WHERE car = ?", (cid,)).fetchone()[0] < config.MAX_PHOTOS:
                new = con.execute("INSERT INTO photo (car, slot, file, width, height) VALUES (?,?,?,?,?)", (cid, slot, name, width, height)).lastrowid
    finally:
        if new is None:
            erase([name])
    erase(p["file"] for p in old)
    return new


def _drop(con, pid):
    # What the AI saw in a photo goes with it. A person's own finding stays.
    con.execute("DELETE FROM finding WHERE photo = ? AND source = 'ai'", (pid,))
    con.execute("UPDATE finding SET box = NULL WHERE photo = ?", (pid,))
    con.execute("DELETE FROM photo WHERE id = ?", (pid,))


def delete_photo(photo):
    with connect() as con:
        _drop(con, photo["id"])
    erase([photo["file"]])


def look(pid, looked):
    with connect() as con:
        con.execute("UPDATE photo SET looked = ?, usable = ?, problem = '' WHERE id = ?", ("person" if looked else None, int(looked), pid))


def photo_data(photo):
    with open(os.path.join(config.FILES, photo["file"]), "rb") as f:
        return f.read()


def erase(names):
    for name in names:
        try:
            os.remove(os.path.join(config.FILES, name))
        except FileNotFoundError:
            pass


# ---------- findings ----------

def _insert(con, cid, f):
    box = json.dumps(f["box"]) if f.get("box") else None
    return con.execute("INSERT INTO finding (car, photo, part, issue, advice, level, box, source, sure) VALUES (?,?,?,?,?,?,?,?,?)",
                       (cid, f.get("photo"), f["part"], f["issue"], f["advice"], f["level"], box, f["source"], int(f.get("sure", True)))).lastrowid


def add_finding(cid, f):
    with connect() as con:
        return _insert(con, cid, f)


def judge(fid, values):
    with connect() as con:
        for k, v in values.items():
            assert k in ("level", "status", "sure")
            con.execute(f"UPDATE finding SET {k} = ? WHERE id = ?", (v, fid))


def delete_finding(fid):
    with connect() as con:
        con.execute("DELETE FROM finding WHERE id = ?", (fid,))


# ---------- the AI inspection ----------

def start_run(cid):
    """Returns the name of the run, or None when one is already under way."""
    run = secrets.token_hex(8)
    with connect() as con:
        return run if con.execute("UPDATE car SET run = ?, error = NULL WHERE id = ? AND run IS NULL", (run, cid)).rowcount else None


def fail_run(cid, run, error):
    with connect() as con:
        con.execute("UPDATE car SET run = NULL, error = ? WHERE id = ? AND run = ?", (error, cid, run))


def finish_run(cid, run, got):
    """Replaces the earlier AI findings. Photos that were removed in the meantime are skipped."""
    with connect() as con:
        con.execute("BEGIN IMMEDIATE")
        if not con.execute("UPDATE car SET run = NULL, reading = ?, inspected = ? WHERE id = ? AND run = ?", (json.dumps(got["reading"]), time.time(), cid, run)).rowcount:
            return
        con.execute("DELETE FROM finding WHERE car = ? AND source = 'ai'", (cid,))
        here = {r["id"] for r in con.execute("SELECT id FROM photo WHERE car = ?", (cid,))}
        for p in got["photos"]:
            # A photo that a person has already approved stays approved.
            con.execute("UPDATE photo SET looked = 'ai', usable = ?, problem = ? WHERE id = ? AND looked IS NOT 'person'", (int(p["usable"]), p["problem"], p["id"]))
        for f in got["findings"]:
            if f["photo"] in here:
                _insert(con, cid, {**f, "source": "ai"})
