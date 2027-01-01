"""The AI parts, with the real Anthropic library talking to a stand-in server."""
import json
from datetime import date, timedelta

import anthropic
import httpx2
import pytest

from staffdesk import ai, config

PDF = b"%PDF-1.4\n%%EOF"


@pytest.fixture
def claude(monkeypatch):
    """Give it replies in order. It keeps every request."""
    class Fake:
        requests, replies = [], []

        def handle(self, request):
            self.requests.append({"headers": dict(request.headers), **json.loads(request.content)})
            reply = self.replies.pop(0)
            if isinstance(reply, int):
                return httpx2.Response(reply, json={"type": "error", "error": {"type": "x", "message": "no"}})
            stop, content = reply
            return httpx2.Response(200, json={"id": "msg_1", "type": "message", "role": "assistant", "model": "m", "content": content, "stop_reason": stop,
                                              "stop_sequence": None, "usage": {"input_tokens": 1, "output_tokens": 1}})
    fake = Fake()
    fake.requests, fake.replies = [], []
    client = anthropic.Anthropic(api_key="test", base_url="http://ai.test", max_retries=0,
                                 http_client=anthropic.DefaultHttpxClient(transport=httpx2.MockTransport(fake.handle)))
    monkeypatch.setattr(ai, "client", lambda: client)
    monkeypatch.setattr(config, "AI", True)
    return fake


def text(value, stop="end_turn"):
    return stop, [{"type": "text", "text": value if isinstance(value, str) else json.dumps(value)}]


def use(name, /, **given):
    return "tool_use", [{"type": "tool_use", "id": f"toolu_{name}", "name": name, "input": given}]


READ = {"kind": "passport", "label": "", "holder": "Ama Boateng", "number": "G123", "issued": "2022-05-01", "expires": "2032-04-30", "checks": []}


def test_reading_a_scan(boss, claude):
    claude.replies = [text(READ)]
    r = boss.post("/api/ai/document", content=PDF)
    assert r.json() == READ
    sent = claude.requests[0]
    assert sent["model"] == "claude-opus-5-6" and sent["fallbacks"] == "default"
    assert "server-side-fallback-2026-07-01" in sent["headers"]["anthropic-beta"]
    assert sent["messages"][0]["content"][0]["source"]["media_type"] == "application/pdf"
    assert sent["output_config"]["format"]["type"] == "json_schema"


def test_dates_that_cannot_be_right_are_not_filled_in(boss, claude):
    claude.replies = [text({**READ, "expires": "2032-02-31"}), text({**READ, "expires": "2020-01-01"})]
    first = boss.post("/api/ai/document", content=PDF).json()
    assert first["expires"] is None and first["checks"]
    assert boss.post("/api/ai/document", content=PDF).json()["checks"]


@pytest.mark.parametrize("reply", [text("{", "max_tokens"), ("refusal", []), text("", "schema_enforcement_failed"), 429, 500, 401])
def test_ai_trouble_is_explained(boss, claude, reply):
    claude.replies = [reply]
    r = boss.post("/api/ai/document", content=PDF)
    assert r.status_code == 502 and "AI" in r.json()["detail"]


def test_preparing_a_record(boss, claude):
    claude.replies = [text({"name": "Ama", "email": "not an address", "phone": "", "job": "Cook", "department": "", "contract": "", "started": "2026-01-05",
                            "born": None, "address": "", "emergency": "", "checks": []})]
    r = boss.post("/api/ai/employee-notes", json={"text": "Ama starts as cook on 5 January 2026"}).json()
    assert r["started"] == "2026-01-05" and r["email"] == "" and "not an address" in r["checks"][0]


@pytest.fixture
def ama(boss):
    e = boss.post("/api/staff", json={"name": "Ama Boateng", "born": "1990-01-01", "address": "12 Secret Street", "notes": "private note", "emergency": "Kofi 555"}).json()["id"]
    d = boss.post(f"/api/staff/{e}/documents", json={"kind": "passport", "number": "G123456", "expires": (date.today() + timedelta(9)).isoformat()}).json()["id"]
    return e, d


def ask(c, q):
    return c.post("/api/chat", json={"messages": [{"role": "user", "content": q}]}).json()


def test_chat_looks_things_up_and_prepares_forms(boss, claude, ama):
    e, d = ama
    claude.replies = [use("find_employees", search="ama"), use("get_employee", employee_id=e),
                      use("prepare_document", employee_id=e, kind="passport", expires="2036-01-01", replaces_document_id=d),
                      text("The renewal is ready for you to check.")]
    r = ask(boss, "Ama renewed her passport until 1 January 2036")
    assert r["ai"] and r["reply"].startswith("The renewal")
    p, = r["proposals"]
    assert p["type"] == "document" and p["employee"] == e and p["replaces"] == d and p["form"]["expires"] == "2036-01-01"
    assert boss.get(f"/api/staff/{e}").json()["documents"][0]["id"] == d          # nothing was saved
    everything = json.dumps(claude.requests)
    assert "Ama Boateng" in everything
    for private in ("G123456", "1990-01-01", "Secret Street", "private note", "Kofi"):
        assert private not in everything
    assert all("thread" not in q for q in claude.requests)


def test_chat_cannot_prepare_wrong_things(boss, claude, ama, make):
    e, d = ama
    claude.replies = [use("prepare_document", employee_id=e, kind="passport", expires="soon"), use("prepare_document", employee_id=e + 999, kind="passport"),
                      use("prepare_document", employee_id=e, kind="visa", replaces_document_id=d + 999), use("prepare_employee", name=""),
                      text("I could not do that.")]
    assert ask(boss, "Do it")["proposals"] == []
    assert [q["messages"][-1]["content"][0]["type"] for q in claude.requests[1:]] == ["tool_result"] * 4


def test_chat_never_sees_another_business(boss, claude, ama, make):
    other = make()
    claude.replies = [use("find_employees"), use("get_employee", employee_id=ama[0]), text("Nobody.")]
    ask(other, "Who works here?")
    assert "Ama" not in json.dumps(claude.requests)


def test_chat_falls_back_to_ready_answers(boss, claude, ama):
    claude.replies = [500]
    r = ask(boss, "What expires in the next 30 days?")
    assert r["ai"] is False and "Ama Boateng: Passport" in r["reply"] and r["note"]


def test_ready_answers_without_ai(boss, ama):
    assert "Passport" in ask(boss, "expiring in 2 weeks?")["reply"]
    assert "No documents expire" in ask(boss, "what is due in the next 3 days")["reply"]
    assert "No documents have expired" in ask(boss, "Which documents have expired?")["reply"]
    assert "National ID" in ask(boss, "what is missing")["reply"]
    assert "Passport: expires" in ask(boss, "show me Boateng")["reply"]
    assert "without AI" in ask(boss, "hello")["reply"]


def test_ai_can_be_turned_off(boss, claude, ama):
    s = boss.get("/api/me").json()
    s.pop("email")
    boss.put("/api/settings", json={**s, "ai": False})
    assert ask(boss, "hello")["ai"] is False and claude.requests == []
    assert boss.post("/api/ai/document", content=PDF).status_code == 400


def test_rewriting_a_reminder(boss, claude, ama):
    claude.replies = [text({"subject": "Rappel", "body": "Bonjour Ama"})]
    r = boss.post(f"/api/staff/{ama[0]}/reminder/rewrite", json={"message": {"subject": "Reminder", "body": "Hello"}, "wish": "in French"})
    assert r.json() == {"subject": "Rappel", "body": "Bonjour Ama"}
