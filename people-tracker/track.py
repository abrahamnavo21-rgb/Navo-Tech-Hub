"""Detects, follows and counts people in a video file or from a camera.

    python track.py video.mp4
    python track.py 0 --show            (webcam)
    python track.py --setup-phone       (alerts on your phone)
"""
import argparse
import csv
import os
import sys
import threading
import time
from collections import defaultdict, deque

import cv2
import numpy as np
import yaml

import phone
from detector import MODELS, Detector, model_path
from rules import LineCounter, ZoneAlert
from tracker import Tracker

HERE = os.path.dirname(os.path.abspath(__file__))
GREEN, RED, YELLOW, WHITE = (80, 200, 80), (60, 60, 230), (0, 215, 255), (255, 255, 255)


def load_settings(path):
    """Reads the settings file and explains anything wrong with it."""
    with open(path, encoding="utf-8") as f:
        s = yaml.safe_load(f)
    if not isinstance(s, dict):
        raise ValueError("the file is empty or not in the expected form")

    def number(where, key, low, high):
        v = where.get(key)
        if isinstance(v, bool) or not isinstance(v, (int, float)) or not low <= v <= high:
            raise ValueError(f"{key} must be a number from {low} to {high}")

    def point(name, p):
        if not (isinstance(p, list) and len(p) == 2
                and all(isinstance(v, (int, float)) and 0 <= v <= 1 for v in p)):
            raise ValueError(f"{name} must be two numbers from 0 to 1, like [0.5, 0.2]")

    number(s, "confidence", 0.1, 1)
    number(s, "frames_per_second", 1, 60)
    number(s, "remember_seconds", 0, 60)
    number(s, "trail_seconds", 0, 60)
    number(s, "phone_gap_seconds", 0, 86400)
    if s.get("model") not in MODELS:
        raise ValueError("model must be " + " or ".join(MODELS))
    for key in ("blur_heads", "save_video"):
        if not isinstance(s.get(key), bool):
            raise ValueError(f"{key} must be true or false")
    if s.get("count_line"):
        for name in ("start", "end"):
            point(f"count_line {name}", s["count_line"].get(name))
        if s["count_line"]["start"] == s["count_line"]["end"]:
            raise ValueError("count_line start and end must be different")
    if s.get("alert_zone"):
        corners = s["alert_zone"].get("corners")
        if not isinstance(corners, list) or len(corners) < 3:
            raise ValueError("alert_zone needs at least 3 corners")
        for p in corners:
            point("each alert_zone corner", p)
        number(s["alert_zone"], "seconds", 0, 86400)
    return s


def blur_head(image, box):
    x1, y1, x2, y2 = box.astype(int)
    head = image[max(0, y1):y1 + max(2, int((y2 - y1) * 0.22)), max(0, x1):x2]
    if head.size:
        tiny = cv2.resize(head, (4, 4), interpolation=cv2.INTER_AREA)
        head[:] = cv2.resize(tiny, (head.shape[1], head.shape[0]), interpolation=cv2.INTER_LINEAR)


def label(image, text, x, y, colour, size):
    (w, h), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, size, 1)
    x = int(np.clip(x, 0, max(0, image.shape[1] - w - 8)))
    y = max(int(y), h + 10)
    cv2.rectangle(image, (x, y - h - 10), (x + w + 8, y), colour, -1)
    cv2.putText(image, text, (x + 4, y - 5), cv2.FONT_HERSHEY_SIMPLEX, size, (0, 0, 0), 1, cv2.LINE_AA)


class PeopleCounter:
    """Runs stages 2 to 4 on one frame at a time and draws the result."""

    def __init__(self, settings, width, height, detect):
        self.s, self.detect = settings, detect
        self.tracker = Tracker(settings["confidence"], settings["remember_seconds"])
        scale = lambda p: (p[0] * width, p[1] * height)
        line, zone = settings.get("count_line"), settings.get("alert_zone")
        self.line = line and LineCounter(scale(line["start"]), scale(line["end"]), 0.01 * np.hypot(width, height))
        self.zone = zone and ZoneAlert([scale(p) for p in zone["corners"]], zone["seconds"])
        self.trails = defaultdict(deque)
        self.alerts = 0
        self.text = max(0.45, height / 1400)

    def process(self, frame, now):
        """Returns (events, picture). Each event is (seconds, person ID, what happened)."""
        boxes = self.detect(frame)
        people = self.tracker.update(boxes, now)
        events = []
        for p in people:
            trail = self.trails[p.id]
            trail.append((now, p.feet))
            while now - trail[0][0] > self.s["trail_seconds"]:
                trail.popleft()
            if self.line and (way := self.line.update(p.id, p.feet)):
                events.append((now, p.id, way))
            if self.zone and self.zone.update(p.id, p.feet, now):
                self.alerts += 1
                events.append((now, p.id, "alert"))
        remembered = self.tracker.remembered
        for rule in filter(None, (self.line, self.zone)):
            rule.forget(remembered)
        for i in self.trails.keys() - remembered:
            del self.trails[i]
        return events, self.draw(frame.copy(), people, boxes)

    def draw(self, image, people, boxes):
        thick = max(2, image.shape[0] // 400)
        if self.s["blur_heads"]:
            # Every box, even the doubtful ones, so a face is not shown before its owner has an ID.
            for box in boxes:
                blur_head(image, box[:4])
        if self.zone:
            busy = any(self.zone.alerting(p.id) for p in people)
            cv2.polylines(image, [self.zone.corners.astype(int)], True, RED if busy else WHITE, thick)
        if self.line:
            a, b = np.array(self.line.start), np.array(self.line.end)
            middle, along = (a + b) / 2, (b - a) / self.line.length
            tip = middle + np.array((-along[1], along[0])) * image.shape[0] * 0.07
            cv2.line(image, a.astype(int).tolist(), b.astype(int).tolist(), YELLOW, thick)
            cv2.arrowedLine(image, middle.astype(int).tolist(), tip.astype(int).tolist(), YELLOW, thick, tipLength=0.4)
        for p in people:
            colour = RED if self.zone and self.zone.alerting(p.id) else GREEN
            points = np.array([q for _, q in self.trails[p.id]]).astype(int)
            cv2.polylines(image, [points], False, YELLOW, thick)
            x1, y1, x2, y2 = p.box.astype(int).tolist()
            cv2.rectangle(image, (x1, y1), (x2, y2), colour, thick)
            label(image, f"ID {p.id}", x1, y1, colour, self.text)
        label(image, self.summary(len(people)), 8, 0, WHITE, self.text * 1.2)
        return image

    def summary(self, visible):
        parts = [f"Now: {visible}"]
        if self.line:
            parts += [f"In: {self.line.count['in']}", f"Out: {self.line.count['out']}"]
        if self.zone:
            parts.append(f"Alerts: {self.alerts}")
        return "   ".join(parts)


class LatestFrame:
    """Reads a camera in the background and hands over only the newest picture.

    Without this, a computer slower than the camera falls further and further behind."""

    def __init__(self, capture):
        self.capture, self.frame, self.stopped = capture, None, False
        self.ready = threading.Condition()
        self.thread = threading.Thread(target=self._work, daemon=True)
        self.thread.start()

    def _work(self):
        ok = True
        while ok and not self.stopped:
            ok, frame = self.capture.read()
            with self.ready:
                self.frame, self.stopped = frame if ok else None, self.stopped or not ok
                self.ready.notify()

    def read(self):
        """Waits for a new picture. (False, None) means the camera has gone."""
        with self.ready:
            self.ready.wait_for(lambda: self.frame is not None or self.stopped, timeout=20)
            frame, self.frame = self.frame, None
        return frame is not None, frame

    def close(self):
        self.stopped = True
        self.thread.join(5)


def run(source, settings, folder, show=False, seconds=None, detect=None, messages=None):
    """Stage 1: reads the frames, and saves the video and the list of events."""
    live = source.isdigit() or "://" in source
    if not live and not os.path.isfile(source):
        raise ValueError(f"no video file at {source}")
    capture = cv2.VideoCapture(int(source) if source.isdigit() else source)
    writer = camera = None
    try:
        ok, frame = capture.read()
        if not ok:
            raise ValueError(f"could not read any pictures from {source}")
        detect = detect or Detector(model_path(settings["model"], os.path.join(HERE, "models")))
        height, width = frame.shape[:2]
        counter = PeopleCounter(settings, width, height, detect)
        rate = capture.get(cv2.CAP_PROP_FPS)
        rate = rate if 1 <= rate <= 240 else 30.0
        step = 1 if live else max(1, round(rate / settings["frames_per_second"]))
        out_rate = settings["frames_per_second"] if live else rate / step

        os.makedirs(folder, exist_ok=True)
        name = "camera" if live else os.path.splitext(os.path.basename(source))[0]
        base = os.path.join(folder, f"{name}-{time.strftime('%Y%m%d-%H%M%S')}")
        if settings["save_video"]:
            writer = cv2.VideoWriter(base + ".mp4", cv2.VideoWriter_fourcc(*"mp4v"), out_rate, (width, height))
            if not writer.isOpened():
                raise ValueError(f"could not create {base}.mp4")
        if live:
            camera = LatestFrame(capture)
        with open(base + ".csv", "w", newline="", encoding="utf-8") as f:
            log = csv.writer(f)
            log.writerow(("time", "seconds", "person_id", "event"))
            began, index, written = time.monotonic(), 0, 0
            try:
                while ok:
                    now = time.monotonic() - began if live else index / rate
                    if seconds is not None and now >= seconds:
                        break
                    if index % step == 0:
                        events, picture = counter.process(frame, now)
                        for when, person, what in events:
                            clock = time.strftime("%Y-%m-%d %H:%M:%S") if live else ""
                            log.writerow((clock, f"{when:.1f}", person, what))
                            if what == "alert" and messages:
                                messages.alert(f"Someone has stayed at the entrance for "
                                               f"{settings['alert_zone']['seconds']:g} seconds.")
                            text = "ALERT: stayed in the zone" if what == "alert" else f"went {what}"
                            print(f"{when:7.1f}s  person {person} {text}")
                        f.flush()
                        # A camera delivers pictures unevenly: repeat or skip to keep real speed.
                        due = int(now * out_rate) + 1 if live else written + 1
                        for _ in range(due - written if writer else 0):
                            writer.write(picture)
                        written = max(written, due)
                        if show:
                            cv2.imshow("People tracker (press q to stop)", picture)
                            if cv2.waitKey(1) & 0xFF == ord("q"):
                                break
                    index += 1
                    ok, frame = (camera or capture).read()
                if live and not ok:
                    print("The camera stopped sending pictures.")
                    if messages:
                        messages.notice("People tracker stopped", "The camera stopped sending pictures. "
                                        "No alerts will arrive until you start it again.")
            except KeyboardInterrupt:
                print("\nStopped.")
        return counter, base
    finally:
        if camera is not None:
            camera.close()
        capture.release()
        if writer is not None:
            writer.release()
        if show:
            cv2.destroyAllWindows()


def main():
    parser = argparse.ArgumentParser(description="Detect, follow and count people in a video.")
    parser.add_argument("source", nargs="?", help="a video file, a camera number (0 is the webcam), or an rtsp:// address")
    parser.add_argument("--settings", default=os.path.join(HERE, "settings.yaml"))
    parser.add_argument("--output", default=os.path.join(HERE, "output"), help="folder for the results")
    parser.add_argument("--show", action="store_true", help="show the video while it runs; press q to stop")
    parser.add_argument("--seconds", type=float, help="stop after this many seconds of video")
    parser.add_argument("--setup-phone", action="store_true", help="get alerts on your phone")
    args = parser.parse_args()
    if args.setup_phone:
        try:
            return phone.setup()
        except (OSError, ValueError, yaml.YAMLError) as e:
            sys.exit(f"Could not set up the phone: {e}")
    if not args.source:
        parser.error("give a video file or a camera number")
    messages = None
    try:
        settings = load_settings(args.settings)
    except (OSError, ValueError, yaml.YAMLError) as e:
        sys.exit(f"Problem in the settings file: {e}")
    try:
        # A recorded video is in the past, so it never sends anything to the phone.
        saved = None if os.path.isfile(args.source) else phone.load()
        if saved:
            messages = phone.Phone(saved, settings["phone_gap_seconds"])
            print("Phone alerts are on.")
        counter, base = run(args.source, settings, args.output, args.show, args.seconds, messages=messages)
    except (OSError, ValueError, RuntimeError, yaml.YAMLError) as e:
        sys.exit(f"Error: {e}")
    finally:
        if messages:
            messages.close()
    if counter.line:
        print(f"In: {counter.line.count['in']}   Out: {counter.line.count['out']}")
    if counter.zone:
        print(f"Alerts: {counter.alerts}")
    print(f"Saved {base}.csv" + (f" and {base}.mp4" if settings["save_video"] else ""))


if __name__ == "__main__":
    main()
