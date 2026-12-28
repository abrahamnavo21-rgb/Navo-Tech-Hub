import csv
import json
import os
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, HTTPServer

import cv2
import numpy as np
import pytest

HERE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, HERE)

import phone
from rules import LineCounter, ZoneAlert
from track import LatestFrame, load_settings, run
from tracker import Tracker


def boxes(*people):
    """People given as (x, score): boxes 40 wide and 100 tall."""
    return np.array([(x, 100, x + 40, 200, s) for x, s in people], float).reshape(-1, 5)


def follow(tracker, frames, dt=0.1):
    return [[p.id for p in tracker.update(b, i * dt)] for i, b in enumerate(frames)]


def test_id_is_kept_while_walking():
    ids = follow(Tracker(), [boxes((10 * i, 0.9)) for i in range(20)])
    assert ids[:2] == [[], []] and all(i == [1] for i in ids[2:])


def test_one_frame_mistake_gets_no_id():
    t = Tracker()
    follow(t, [boxes((10, 0.9)), boxes(), boxes(), boxes()])
    assert t.total == 0


def test_id_survives_being_hidden_but_not_for_ever():
    def walk(hidden):
        return [boxes((8 * i, 0.9)) if i < 10 or i >= 10 + hidden else boxes() for i in range(20 + hidden)]
    assert follow(Tracker(), walk(8))[-1] == [1]
    assert follow(Tracker(), walk(30))[-1] == [2]


def test_weak_box_continues_a_person_but_never_starts_one():
    assert follow(Tracker(), [boxes((10, 0.9))] * 5 + [boxes((10, 0.2))] * 5)[-1] == [1]
    assert follow(Tracker(), [boxes((10, 0.2))] * 10)[-1] == []


def test_two_people_passing_keep_their_ids():
    t = Tracker()
    for i in range(41):
        a, b = 10 * i, 400 - 10 * i
        shown = boxes((a, 0.9), (b, 0.9)) if abs(a - b) > 20 else boxes((a, 0.9))
        people = {p.id: p.box[0] for p in t.update(shown, i * 0.1)}
        if i == 5:
            first = min(people, key=people.get)
    assert t.total == 2 and people[first] == 400


def test_line_counts_both_ways():
    line = LineCounter((100, 0), (100, 200), 5)
    assert [line.update(1, (x, 50)) for x in (150, 103, 97, 60, 97, 103, 150)] == [None, None, None, "in", None, None, "out"]
    assert line.count == {"in": 1, "out": 1}


def test_line_ignores_wobble_and_walking_around_it():
    line = LineCounter((100, 0), (100, 200), 5)
    for x in (120, 103, 97, 103, 97, 103, 120):
        line.update(1, (x, 50))
    line.update(2, (120, 300))
    line.update(2, (80, 300))
    assert line.count == {"in": 0, "out": 0}


def test_zone_alerts_once_per_visit():
    zone = ZoneAlert([(0, 0), (100, 0), (100, 100), (0, 100)], 3)
    inside, outside = (50, 50), (150, 50)
    path = [inside] * 6 + [outside] * 3 + [inside] * 5
    assert [t for t, p in enumerate(path) if zone.update(1, p, t)] == [3, 12]


def test_zone_ignores_a_short_step_outside():
    zone = ZoneAlert([(0, 0), (100, 0), (100, 100), (0, 100)], 3)
    path = [(50, 50)] * 10 + [(101, 50)] * 5 + [(50, 50)] * 20
    assert [i for i, p in enumerate(path) if zone.update(1, p, i * 0.1)] == [30]


def test_supplied_settings_are_valid():
    load_settings(os.path.join(HERE, "settings.yaml"))


@pytest.mark.parametrize("old, new, message", [
    ("model: fast", "model: huge", "model must be"),
    ("start: [0.2, 0.6]", "start: [5, 0]", "count_line start"),
    ("confidence: 0.5", "confidence: high", "confidence must be"),
])
def test_bad_settings_are_explained(tmp_path, old, new, message):
    text = open(os.path.join(HERE, "settings.yaml"), encoding="utf-8").read()
    assert old in text
    (tmp_path / "s.yaml").write_text(text.replace(old, new), encoding="utf-8")
    with pytest.raises(ValueError, match=message):
        load_settings(tmp_path / "s.yaml")


def test_whole_run_on_a_video(tmp_path):
    """A white block walks right to left: counted, then alerted. The detector is a stand-in."""
    video = str(tmp_path / "walk.mp4")
    w = cv2.VideoWriter(video, cv2.VideoWriter_fourcc(*"mp4v"), 20, (320, 240))
    for i in range(120):
        frame = np.zeros((240, 320, 3), np.uint8)
        x = max(40, 260 - 4 * i)
        frame[100:200, x:x + 40] = 255
        w.write(frame)
    w.release()

    def detect(frame):
        x, y, bw, bh = cv2.boundingRect((frame[..., 0] > 128).astype(np.uint8))
        return np.array([(x, y, x + bw, y + bh, 0.9)], float)

    settings = load_settings(os.path.join(HERE, "settings.yaml"))
    settings["count_line"] = {"start": [0.5, 0], "end": [0.5, 1]}
    settings["alert_zone"] = {"corners": [[0, 0.5], [0.4, 0.5], [0.4, 1], [0, 1]], "seconds": 2}
    counter, base = run(video, settings, str(tmp_path / "out"), detect=detect)
    assert counter.line.count == {"in": 1, "out": 0} and counter.alerts == 1
    with open(base + ".csv") as f:
        assert [r["event"] for r in csv.DictReader(f)] == ["in", "alert"]
    saved = cv2.VideoCapture(base + ".mp4")
    assert saved.get(cv2.CAP_PROP_FRAME_COUNT) == 60 and saved.get(cv2.CAP_PROP_FPS) == 10


@pytest.fixture
def ntfy():
    """A stand-in for the ntfy server. The first `fail` requests are refused."""
    class Server(HTTPServer):
        got, fail = [], 0

    class Handler(BaseHTTPRequestHandler):
        def do_POST(self):
            body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
            refuse = self.server.fail > 0
            self.server.fail -= 1
            if not refuse:
                self.server.got.append(body)
            self.send_response(503 if refuse else 200)
            self.end_headers()

        def log_message(self, *args):
            pass

    server = Server(("127.0.0.1", 0), Handler)
    server.got = []
    threading.Thread(target=server.serve_forever, daemon=True).start()
    yield server, {"server": f"http://127.0.0.1:{server.server_port}", "topic": "t"}
    server.shutdown()


def test_phone_limits_messages_and_mentions_skipped_ones(ntfy):
    server, saved = ntfy
    now = [0]
    p = phone.Phone(saved, 60, clock=lambda: now[0])
    for now[0] in (0, 10, 20, 70):
        p.alert("Hello.")
    p.close()
    assert [m["message"] for m in server.got] == ["Hello.", "Hello. (2 more since the last message.)"]
    assert server.got[0]["topic"] == "t"


def test_phone_tries_again_after_a_failure(ntfy, monkeypatch):
    server, saved = ntfy
    monkeypatch.setattr(phone, "RETRY_AFTER", (0, 0))
    server.fail = 2
    p = phone.Phone(saved, 60)
    p.alert("Hello.")
    p.close()
    assert len(server.got) == 1


def test_phone_setup_keeps_the_same_topic(tmp_path, monkeypatch):
    sent = []
    monkeypatch.setattr("builtins.input", lambda *_: "")
    monkeypatch.setattr(phone, "send", lambda p, *_: sent.append(p["topic"]))
    path = str(tmp_path / "phone.yaml")
    assert phone.load(path) is None
    phone.setup(path)
    phone.setup(path)
    assert len(sent) == 2 and sent[0] == sent[1] and len(sent[0]) > 20


def test_slow_computer_gets_the_newest_picture():
    class Camera:
        n = 0

        def read(self):
            time.sleep(0.01)
            self.n += 1
            return self.n <= 50, self.n

    camera = LatestFrame(Camera())
    seen = []
    while (got := camera.read())[0]:
        seen.append(got[1])
        time.sleep(0.1)
    camera.close()
    assert len(seen) < 15 and seen == sorted(seen) and seen[2] > 10
