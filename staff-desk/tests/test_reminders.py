"""When reminders are due, that each is sent once, and that nothing out of date is sent."""
import smtplib
from datetime import date, datetime, timedelta, timezone

import pytest

from staffdesk import config, db, mailer, reminders, rules

DAYS = rules.REMIND_DAYS


@pytest.mark.parametrize("left,expected", [(61, None), (60, 60), (45, 60), (30, 30), (8, 14), (7, 7), (2, 7), (1, 1), (0, 0),
                                           (-1, -1), (-7, -1), (-8, -8), (-22, -22), (-400, -22)])
def test_stage(left, expected):
    assert rules.stage(left, DAYS) == expected


def business(c):
    return next(b for b in db.businesses() if b["email"] == c.email)


def add(c, left, name="Ama Boateng", email="ama@example.com", kind="passport"):
    e = c.post("/api/staff", json={"name": name, "email": email}).json()["id"]
    return e, doc(c, e, left, kind)


def doc(c, e, left, kind="passport", **more):
    expires = (date.today() + timedelta(left)).isoformat()
    return c.post(f"/api/staff/{e}/documents", json={"kind": kind, "expires": expires, **more}).json()["id"]


@pytest.fixture
def at(monkeypatch):
    """Moves the calendar. Monrovia is on UTC all year."""
    def move(days):
        monkeypatch.setattr(rules, "today", lambda b: date.today() + timedelta(days))
    move(0)
    return move


def test_each_stage_is_sent_once(boss, outbox, at):
    add(boss, 30)
    for day in range(0, 70):
        at(day)
        for _ in range(2):
            reminders.run(business(boss))
    to_ama = [m for m in outbox if m["to"] == "ama@example.com"]
    assert len(to_ama) == 9             # 30, 14, 7 and 1 days before, the day itself, and 4 weekly ones after
    assert len([m for m in outbox if m["to"] == boss.email]) == 9
    assert to_ama[0]["subject"] == "Reminder: please renew your Passport"
    assert to_ama[-1]["subject"].startswith("Action needed")


def test_missed_days_are_caught_up(boss, outbox, at):
    add(boss, 30)
    at(20)              # the server was off on day 30 and day 14
    assert reminders.run(business(boss))["sent"] == 2
    assert reminders.run(business(boss))["created"] == 0


def test_one_message_lists_everything_due(boss, outbox, at):
    e, _ = add(boss, 5)
    doc(boss, e, -3, "visa")
    doc(boss, e, 300, "medical")
    reminders.run(business(boss))
    mail, = [m for m in outbox if m["to"] == "ama@example.com"]
    assert "Passport: expires on" in mail["body"] and "Visa: expired on" in mail["body"] and "Medical" not in mail["body"]
    assert mail["subject"] == "Action needed: 2 documents to renew"


def test_renewal_stops_reminders_and_keeps_history(boss, outbox, at):
    e, old = add(boss, 5)
    new = doc(boss, e, 1800, replaces=old)
    assert reminders.run(business(boss))["created"] == 0
    person = boss.get(f"/api/staff/{e}").json()
    assert [d["id"] for d in person["documents"]] == [new] and [d["id"] for d in person["history"]] == [old]
    assert boss.post(f"/api/staff/{e}/documents", json={"kind": "passport", "replaces": old}).status_code == 409


def test_people_who_left_and_samples_get_nothing(boss, outbox, at):
    e, _ = add(boss, 5)
    person = boss.get(f"/api/staff/{e}").json()
    boss.put(f"/api/staff/{e}", json={"name": person["name"], "email": person["email"], "status": "left"})
    boss.post("/api/sample")
    result = reminders.run(business(boss))
    assert outbox == [] and result["sent"] == 0 and result["waiting"] == 4
    first = boss.get("/api/reminders").json()[0]
    assert boss.post(f"/api/reminders/{first['id']}/send").json()["status"] == "waiting" and outbox == []


def test_without_email_reminders_wait_then_go_out(boss, at, request):
    add(boss, 5)
    assert reminders.run(business(boss)) == {"created": 1, "sent": 0, "failed": 0, "waiting": 1}
    r, = boss.get("/api/reminders").json()
    assert r["status"] == "waiting" and "not set up" in r["error"]
    outbox = request.getfixturevalue("outbox")
    reminders.tick()
    assert [m["to"] for m in outbox if m["to"] == "ama@example.com"] == ["ama@example.com"]


def test_waiting_reminder_is_dropped_after_renewal_or_switching_off(boss, make, at):
    e, old = add(boss, 5)
    reminders.run(business(boss))
    doc(boss, e, 900, replaces=old)
    assert boss.get("/api/reminders").json() == []
    other = make()
    add(other, 5)
    reminders.run(business(other))
    s = other.get("/api/me").json()
    s.pop("email")
    assert other.put("/api/settings", json={**s, "to_employee": False}).status_code == 200
    assert other.get("/api/reminders").json() == []


def test_failed_reminder_is_tried_again(boss, outbox, at, monkeypatch):
    add(boss, 5)
    good = mailer.send

    def bad(*_):
        raise mailer.MailError("The mail server refused this address.")
    monkeypatch.setattr(mailer, "send", bad)
    assert reminders.run(business(boss))["failed"] == 2
    monkeypatch.setattr(mailer, "send", good)
    reminders.tick()
    assert outbox == []                 # not before an hour has passed
    monkeypatch.setattr(reminders, "RETRY_AFTER", -1)
    reminders.tick()
    assert len([m for m in outbox if m["to"] in ("ama@example.com", boss.email)]) == 2


def test_daily_run_waits_for_the_hour(boss, outbox, at, monkeypatch):
    ran = []
    monkeypatch.setattr(reminders, "run", lambda b: ran.append(b["email"]))
    d = date.today()
    reminders.tick(datetime(d.year, d.month, d.day, 7, 59, tzinfo=timezone.utc).timestamp())
    assert boss.email not in ran
    reminders.tick(datetime(d.year, d.month, d.day, 8, 0, tzinfo=timezone.utc).timestamp())
    assert ran.count(boss.email) == 1


def test_send_by_hand(boss, outbox, at):
    e, _ = add(boss, 5)
    draft = boss.get(f"/api/staff/{e}/reminder").json()
    assert "Ama Boateng" in draft["body"] and "Kollie Stores" in draft["body"]
    r = boss.post(f"/api/staff/{e}/reminder", json={"subject": "Hi", "body": "Please renew."}).json()
    assert r["status"] == "sent" and outbox[0] == {"to": "ama@example.com", "subject": "Hi", "body": "Please renew."}
    assert boss.post(f"/api/reminders/{r['id']}/send").json()["status"] == "sent" and len(outbox) == 1


def test_real_message(monkeypatch):
    """The message as a mail server would receive it."""
    got = []

    class Fake:
        def __init__(self, *a, **k): pass
        def __enter__(self): return self
        def __exit__(self, *a): pass
        def starttls(self, context): got.append("tls")
        def login(self, *a): got.append("login")
        def send_message(self, m): got.append(m)
    monkeypatch.setattr(smtplib, "SMTP", Fake)
    monkeypatch.setattr(config, "SMTP_FROM", "desk@example.com")
    monkeypatch.setattr(config, "SMTP_USER", "desk")
    mailer.send("a@example.com", "Zoë’s visa", "Héllo", "Café, Ltd", "boss@example.com")
    assert got[:2] == ["tls", "login"]
    assert got[2]["From"] == '"Café, Ltd" <desk@example.com>' or "desk@example.com" in got[2]["From"]
    assert got[2]["Reply-To"] == "boss@example.com" and got[2].get_content().strip() == "Héllo"
    with pytest.raises(ValueError):
        mailer.send("a@example.com", "x\nBcc: all@example.com", "b", "c")
