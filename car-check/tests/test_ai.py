"""The AI inspection, with the real Anthropic library talking to a stand-in server."""
import json
import time

import anthropic
import httpx2
import pytest

from carcheck import ai, config
from conftest import add, complete, new


def stream(text, stop="end_turn"):
    events = [{"type": "message_start", "message": {"id": "msg_1", "type": "message", "role": "assistant", "model": "m", "content": [], "stop_reason": None, "stop_sequence": None, "usage": {"input_tokens": 1, "output_tokens": 1}}},
              {"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}},
              {"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": text}}, {"type": "content_block_stop", "index": 0},
              {"type": "message_delta", "delta": {"stop_reason": stop, "stop_sequence": None}, "usage": {"output_tokens": 5}}, {"type": "message_stop"}]
    return "".join(f"event: {e['type']}\ndata: {json.dumps(e)}\n\n" for e in events)


@pytest.fixture
def claude(monkeypatch):
    class Fake:
        def __init__(self):
            self.requests, self.replies = [], []

        def handle(self, request):
            self.requests.append({"headers": dict(request.headers), **json.loads(request.content)})
            reply = self.replies.pop(0)
            if callable(reply):
                reply = reply()
            if isinstance(reply, int):
                return httpx2.Response(reply, json={"type": "error", "error": {"type": "x", "message": "no"}})
            return httpx2.Response(200, headers={"content-type": "text/event-stream"}, content=reply)
    fake = Fake()
    client = anthropic.Anthropic(api_key="test", base_url="http://ai.test", max_retries=0, http_client=anthropic.DefaultHttpxClient(transport=httpx2.MockTransport(fake.handle)))
    monkeypatch.setattr(ai, "client", lambda: client)
    monkeypatch.setattr(config, "AI", True)
    return fake


def answer(count, findings=(), **more):
    return stream(json.dumps({"photos": [{"photo": n, "usable": True, "problem": ""} for n in range(1, count + 1)], "findings": list(findings), "vin": "", "mileage": None, "unit": "",
                              "doubts": [], "summary": "Fine.", "questions": [], "watch": [], **more}))


def found(photo=1, box=(10, 20, 200, 300), level="moderate", sure=True, part="Door"):
    return {"photo": photo, "box": box and dict(zip(("left", "top", "right", "bottom"), box)), "part": part, "issue": "Dent", "level": level, "sure": sure, "advice": "Repair it."}


def inspect(c, car):
    r = c.post(f"/api/cars/{car['id']}/inspect")
    assert r.status_code == 200, r.text
    for _ in range(200):
        now = c.get(f"/api/cars/{car['id']}").json()
        if not now["running"]:
            return now
        time.sleep(0.02)
    raise AssertionError("still running")


def test_what_is_sent(me, claude):
    c = new(me, plate="AB 1234", notes="Never crashed")
    add(me, c, "front", "left")
    claude.replies = [answer(2)]
    inspect(me, c)
    q, = claude.requests
    assert q["model"] == "claude-opus-5-6" and q["fallbacks"] == "default" and "server-side-fallback-2026-07-01" in q["headers"]["anthropic-beta"]
    assert q["output_config"]["effort"] == "high" and q["output_config"]["format"]["type"] == "json_schema"
    content = q["messages"][0]["content"]
    assert [b["type"] for b in content] == ["text", "image", "text", "image", "text"]
    assert content[0]["text"] == "Photo 1: Front (1200 x 800 pixels)"
    words = json.dumps([b for b in content if b["type"] == "text"])
    assert "Never crashed" in words and "AB 1234" not in words and "NZE1610012345" not in words


def test_the_ai_writes_in_the_chosen_language(me, claude):
    c = new(me)
    add(me, c, "front")
    assert me.put("/api/me", json={"name": "K", "ai": True, "language": "Klingon"}).status_code == 422
    assert me.put("/api/me", json={"name": "K", "ai": True, "language": "Français"}).json()["language"] == "Français"
    claude.replies = [answer(1)]
    inspect(me, c)
    assert claude.requests[0]["messages"][0]["content"][-1]["text"].endswith("Write in Français.")


def test_findings_and_readings(me, claude):
    c = new(me)
    car = complete(me, c)
    first = car["photos"][0]["id"]
    n = len(car["photos"])
    claude.replies = [answer(n, [found(), found(box=(-50, 0, 9999, 9999)), found(box=(5, 5, 5, 5)), found(photo=99), found(sure=False, level="danger")],
                             vin="NZE161-0012345", mileage=180000, unit="km", questions=["Why?", " "])]
    now = inspect(me, c)
    assert [f["box"] for f in now["findings"] if f["sure"]] == [[10, 20, 200, 300], [0, 0, 1200, 800], None]
    assert all(f["photo"] == first for f in now["findings"]) and len(now["findings"]) == 4
    assert now["reading"]["questions"] == ["Why?"]
    r = now["result"]
    assert r["kind"] == "stop" and len(r["flags"]) == 1 and "mileage" in r["flags"][0]["key"]
    assert len(r["items"]) == 3 and "danger" not in {i["level"] for i in r["items"]}        # the unsure one waits for a person
    unsure = next(f["id"] for f in now["findings"] if not f["sure"])
    r = me.put(f"/api/cars/{c['id']}/findings/{unsure}", json={"sure": True}).json()["result"]
    assert "danger" in {i["level"] for i in r["items"]}
    assert me.delete(f"/api/cars/{c['id']}/findings/{unsure}").status_code == 400


def test_inspecting_again_replaces_only_ai_findings(me, claude):
    c = new(me)
    add(me, c, "front")
    me.post(f"/api/cars/{c['id']}/findings", json={"part": "Roof", "issue": "Hail", "level": "minor"})
    claude.replies = [answer(1, [found(part="Old")]), answer(1, [found(part="New")])]
    inspect(me, c)
    assert sorted(f["part"] for f in inspect(me, c)["findings"]) == ["New", "Roof"]


def test_unusable_and_forgotten_photos_do_not_count(me, claude):
    c = new(me)
    add(me, c, "front", "rear", "left")
    claude.replies = [answer(0, photos=[{"photo": 1, "usable": False, "problem": "Too dark."}, {"photo": 2, "usable": True, "problem": ""}])]
    now = inspect(me, c)
    assert [(p["looked"], p["usable"], p["problem"]) for p in now["photos"]] == [("ai", False, "Too dark."), ("ai", True, ""), (None, False, "")]
    text = " ".join(t["text"] for t in now["result"]["todo"])
    assert "take again: Front" in text and "inspected yet: Left side" in text


def test_a_photo_deleted_during_the_inspection(me, claude):
    c = new(me)
    pid = add(me, c, "front", "rear")["photos"][0]["id"]

    def reply():
        me.delete(f"/api/cars/{c['id']}/photos/{pid}")
        return answer(2, [found(1), found(2)])
    claude.replies = [reply]
    now = inspect(me, c)
    assert len(now["photos"]) == 1 and [f["photo"] for f in now["findings"]] == [now["photos"][0]["id"]]


@pytest.mark.parametrize("reply", [stream("{", "max_tokens"), stream("", "refusal"), stream("", "schema_enforcement_failed"), stream("not json"), 429, 500, 401])
def test_trouble_is_explained_and_changes_nothing(me, claude, reply):
    c = new(me)
    add(me, c, "front")
    claude.replies = [answer(1, [found()]), reply]
    inspect(me, c)
    now = inspect(me, c)
    assert "AI" in now["error"] and len(now["findings"]) == 1


def test_when_ai_cannot_be_used(me, claude, monkeypatch):
    c = new(me)
    at = f"/api/cars/{c['id']}/inspect"
    assert me.post(at).status_code == 400                       # no photos
    add(me, c, "front")
    me.put("/api/me", json={"name": "K", "ai": False})
    assert me.post(at).status_code == 400
    me.put("/api/me", json={"name": "K", "ai": True})
    monkeypatch.setattr(config, "AI", False)
    assert me.post(at).status_code == 400
    monkeypatch.setattr(config, "AI", True)
    sample = me.post("/api/sample").json()
    assert me.post(f"/api/cars/{sample['id']}/inspect").status_code == 400
    assert claude.requests == []
