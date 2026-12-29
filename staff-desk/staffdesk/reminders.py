"""Decides who to remind, writes the message, and sends it. Runs once a day for each business."""
import logging
import sqlite3
import threading
import time
from datetime import datetime
from zoneinfo import ZoneInfo

from . import config, db, mailer, rules

log = logging.getLogger("staffdesk")
_lock = threading.Lock()          # the daily run and "Check now" must not overlap
RETRY_AFTER, MAX_TRIES = 3600, 5


# ---------- the messages ----------
# They give dates, not "in 14 days", so a message that is sent a little later is still right.

def _line(doc, on):
    if not doc["expires"]:
        return doc["title"]
    n = rules.days_left(doc["expires"], on)
    return f"{doc['title']}: {'expired on' if n < 0 else 'expires on'} {rules.day(doc['expires'])}"


def employee_message(b, employee, docs):
    on = rules.today(b)
    kind = "Action needed" if any(d["status"] == "expired" for d in docs) else "Reminder"
    if len(docs) == 1:
        subject, needs, them = f"please renew your {docs[0]['title']}", "this document needs", "it"
    else:
        subject, needs, them = f"{len(docs)} documents to renew", "these documents need", "them"
    lines = "\n".join(f"- {_line(d, on)}" for d in docs)
    return {
        "subject": f"{kind}: {subject}",
        "body": f"Hello {employee['name']},\n\nOur records show that {needs} your attention:\n\n{lines}\n\n"
                f"Please renew {them} and send us a copy of the new version. If you have already done this, reply to this "
                f"message and we will update your record.\n\nThank you,\n{b['name']}",
    }


def manager_message(b, found):
    on = rules.today(b)
    blocks = "\n\n".join(f"{e['name']}{' (' + e['job'] + ')' if e['job'] else ''}\n" + "\n".join(f"- {_line(d, on)}" for d in docs)
                         for e, docs in found)
    count = sum(len(docs) for _, docs in found)
    return {"subject": f"Staff documents: {count} to renew",
            "body": f"These staff documents have reached a reminder date:\n\n{blocks}\n\nOpen Navo Staff Desk to see everything "
                    f"that is due, or to record a renewal.\n\n{b['name']}"}


# ---------- creating reminders ----------

def _create(b, message, audience, employee, items, auto):
    """items: (document, stage). Returns None if one of the stages already has its reminder."""
    try:
        with db.connect() as con:
            if auto and employee:       # the new message lists everything still due, so it takes the place of older unsent ones
                con.execute("UPDATE reminder SET status = 'cancelled' WHERE employee = ? AND auto = 1 AND status IN ('waiting', 'failed')", (employee["id"],))
            rid = db._insert(con, "reminder", {"business": b["id"], "employee": employee and employee["id"], "created": time.time(), "auto": int(auto), **message})
            con.executemany("INSERT INTO reminder_item VALUES (?, ?, ?, ?, ?)", [(rid, d["id"], d["expires"], audience, s) for d, s in items])
            return rid
    except sqlite3.IntegrityError:
        return None


def _claimed(b):
    with db.connect() as con:
        return {tuple(r) for r in con.execute(
            "SELECT document, reminder_item.expires, audience, stage FROM reminder_item JOIN reminder ON reminder.id = reminder WHERE business = ?", (b["id"],))}


def _needs(e):
    return [d for d in e["documents"] if d["status"] in ("expired", "soon")]


def run(b):
    """Creates and sends the reminders that are due today. Safe to run again: each one is made only once."""
    with _lock:
        tidy(b)
        on, claimed, digest, made = rules.today(b), _claimed(b), [], []
        for e in db.staff(b):
            if e["status"] != "active":
                continue
            due = [(d, rules.stage(d["days_left"], b["remind_days"])) for d in _needs(e)]
            new = lambda who: [(d, s) for d, s in due if (d["id"], d["expires"], who, s) not in claimed]
            if b["to_employee"] and (fresh := new("employee")):
                keep = {d["id"] for d, _ in fresh}
                items = [(d, s if d["id"] in keep else None) for d, s in due]
                made.append(_create(b, employee_message(b, e, [d for d, _ in due]), "employee", e, items, True))
            if not e["sample"] and (fresh := new("manager")):
                digest.append((e, fresh))
        # Without a mail server the overview page already shows the manager the same list.
        if b["to_manager"] and config.email_ready() and digest:
            message = manager_message(b, [(e, [d for d, _ in items]) for e, items in digest])
            made.append(_create(b, message, "manager", None, [i for _, items in digest for i in items], True))
        db.update_business(b["id"], last_run=on.isoformat())
        made = [rid for rid in made if rid]
    results = [deliver(b, rid) for rid in made]
    return {"created": len(made), "sent": results.count("sent"), "failed": results.count("failed"), "waiting": results.count("waiting")}


def tidy(b):
    """Cancels unsent reminders whose documents were renewed, changed or deleted, whose
    employee left, or that the settings now turn off."""
    with db.connect() as con:
        con.execute("""
            UPDATE reminder SET status = 'cancelled' WHERE business = ? AND status IN ('waiting', 'failed') AND (
              EXISTS (SELECT 1 FROM employee WHERE employee.id = reminder.employee AND employee.status != 'active')
              OR (auto = 1 AND NOT EXISTS (
                SELECT 1 FROM reminder_item i JOIN document d ON d.id = i.document
                WHERE i.reminder = reminder.id AND d.current = 1 AND d.expires IS i.expires)))""", (b["id"],))
        for who, wanted in (("employee IS NOT NULL", b["to_employee"]), ("employee IS NULL", b["to_manager"])):
            if not wanted:
                con.execute(f"UPDATE reminder SET status = 'cancelled' WHERE business = ? AND auto = 1 AND status IN ('waiting', 'failed') AND {who}", (b["id"],))


# ---------- sending ----------

def recipient(b, reminder):
    """(address, reason it cannot be emailed)."""
    if reminder["employee"] is None:
        return b["manager_email"], None if b["manager_email"] else "No address for the daily summary."
    e = db.employee(b, reminder["employee"])
    if e["sample"]:
        return "", "Sample employee. Nothing is sent."
    if not e["email"]:
        return "", "This employee has no email address."
    return e["email"], None


def get(b, rid):
    with db.connect() as con:
        row = con.execute("SELECT * FROM reminder WHERE id = ? AND business = ?", (rid, b["id"])).fetchone()
    return dict(row) if row else None


def deliver(b, rid):
    """Sends a waiting or failed reminder. Returns its new status."""
    r = get(b, rid)
    if r is None or r["status"] not in ("waiting", "failed"):
        return r and r["status"]
    to, problem = recipient(b, r)
    if not problem and not config.email_ready():
        problem = "Email is not set up on this server."
    if problem:
        _set(rid, status="waiting", error=problem)
        return "waiting"
    with db.connect() as con:       # claim it, so that two clicks cannot send it twice
        if con.execute("UPDATE reminder SET status = 'sending', recipient = ?, tried = ?, tries = tries + 1 WHERE id = ? AND status IN ('waiting', 'failed')",
                       (to, time.time(), rid)).rowcount != 1:
            return "sending"
    try:
        mailer.send(to, r["subject"], r["body"], b["name"], b["manager_email"])
    except Exception as e:
        if not isinstance(e, mailer.MailError):
            log.exception("Could not send reminder %s", rid)
        _set(rid, status="failed", error=str(e) if isinstance(e, mailer.MailError) else "The message could not be sent.")
        return "failed"
    _set(rid, status="sent", error=None)
    return "sent"


def _set(rid, **values):
    with db.connect() as con:
        db._update(con, "reminder", rid, values)


def mark_done(b, rid):
    """The manager sent it another way, such as WhatsApp."""
    with db.connect() as con:
        return con.execute("UPDATE reminder SET status = 'sent', recipient = 'by hand', error = NULL WHERE id = ? AND business = ? AND status IN ('waiting', 'failed')",
                           (rid, b["id"])).rowcount == 1


def cancel(b, rid):
    with db.connect() as con:
        return con.execute("UPDATE reminder SET status = 'cancelled' WHERE id = ? AND business = ? AND status IN ('waiting', 'failed')",
                           (rid, b["id"])).rowcount == 1


def send_manual(b, employee, message):
    rid = _create(b, message, "employee", employee, [(d, None) for d in _needs(employee)], False)
    return rid, deliver(b, rid)


def recent(b, most=200):
    tidy(b)
    with db.connect() as con:
        rows = con.execute("SELECT reminder.*, employee.name AS employee_name, employee.phone, employee.email FROM reminder LEFT JOIN employee ON employee.id = employee "
                           "WHERE reminder.business = ? AND reminder.status != 'cancelled' "
                           "ORDER BY reminder.status IN ('waiting', 'failed') DESC, reminder.created DESC LIMIT ?", (b["id"], most)).fetchall()
    return [dict(r) for r in rows]


# ---------- the clock ----------

def tick(now=None):
    """One look at every business: the daily run if its hour has come, then anything that can be tried again."""
    for b in db.businesses():
        try:
            local = datetime.fromtimestamp(now or time.time(), ZoneInfo(b["timezone"]))
            if local.hour >= b["send_hour"] and b["last_run"] != local.date().isoformat():
                run(b)
            if config.email_ready():
                tidy(b)
                with db.connect() as con:
                    again = [r["id"] for r in con.execute(
                        "SELECT id FROM reminder WHERE business = ? AND auto = 1 AND (status = 'waiting' OR (status = 'failed' AND tries < ? AND tried < ?))",
                        (b["id"], MAX_TRIES, time.time() - RETRY_AFTER))]
                for rid in again:
                    deliver(b, rid)
        except Exception:
            log.exception("Reminders failed for business %s", b["id"])


class Clock(threading.Thread):
    def __init__(self):
        super().__init__(daemon=True, name="reminders")
        self.stop = threading.Event()

    def run(self):
        with db.connect() as con:
            con.execute("UPDATE reminder SET status = 'failed', tries = ?, error = 'The server stopped while sending this. It may have arrived: "
                        "check before you send it again.' WHERE status = 'sending'", (MAX_TRIES,))
        while not self.stop.is_set():
            tick()
            self.stop.wait(300)
