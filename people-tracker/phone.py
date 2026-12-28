"""Sends alerts to a phone through ntfy (https://ntfy.sh), a free notification app.

Only words are sent, never pictures. Anyone who knows the topic name can read the messages,
so it is long and random, and kept in phone.yaml, which git ignores."""
import json
import os
import queue
import secrets
import threading
import time
import urllib.request

import yaml

FILE = os.path.join(os.path.dirname(os.path.abspath(__file__)), "phone.yaml")
RETRY_AFTER = (2, 10, 30)       # seconds to wait after each failed try


def load(path=FILE):
    """The saved phone settings, or None if no phone is set up."""
    if not os.path.exists(path):
        return None
    with open(path, encoding="utf-8") as f:
        saved = yaml.safe_load(f)
    if not isinstance(saved, dict) or not saved.get("topic") or not str(saved.get("server", "")).startswith("http"):
        raise ValueError("phone.yaml is damaged: delete it and run --setup-phone again")
    return saved


def send(phone, title, message):
    body = json.dumps({"topic": phone["topic"], "title": title, "message": message, "priority": 4}).encode()
    request = urllib.request.Request(phone["server"], body, {"Content-Type": "application/json"})
    with urllib.request.urlopen(request, timeout=10):
        pass


def setup(path=FILE):
    """Creates the private topic, explains the phone side, and sends a test."""
    phone = load(path)
    if not phone:
        phone = {"server": "https://ntfy.sh", "topic": "shop-" + secrets.token_hex(10)}
        with open(path, "w", encoding="utf-8") as f:
            yaml.safe_dump(phone, f)
    print("1. Install the free app called ntfy on your phone (App Store or Google Play)")
    print("2. In the app press +, and subscribe to this topic:\n")
    print(f"      {phone['topic']}\n")
    print("   Keep it private: anyone who has it can read your alerts.")
    input("3. Press Enter here when that is done, to send a test message... ")
    send(phone, "People tracker", "Test message: phone alerts are working.")
    print("Sent. If nothing arrives in a minute, check the topic and the app's notification permission.")


class Phone:
    """Sends in the background, so a slow connection never holds up the camera."""

    def __init__(self, phone, gap_seconds, clock=time.monotonic):
        self.phone, self.gap, self.clock = phone, gap_seconds, clock
        self.last, self.skipped = None, 0
        self.waiting = queue.Queue()
        self.worker = threading.Thread(target=self._work, daemon=True)
        self.worker.start()

    def alert(self, message):
        """Sends unless one was sent moments ago. Skipped alerts are mentioned in the next one."""
        now = self.clock()
        if self.last is not None and now - self.last < self.gap:
            self.skipped += 1
            return
        if self.skipped:
            message += f" ({self.skipped} more since the last message.)"
        self.last, self.skipped = now, 0
        self.notice("Shop entrance alert", message)

    def notice(self, title, message):
        self.waiting.put((title, message))

    def _work(self):
        while (item := self.waiting.get()) is not None:
            for wait in (*RETRY_AFTER, None):
                try:
                    send(self.phone, *item)
                    break
                except OSError as e:
                    if wait is None:
                        print(f"Could not send the phone message: {e}")
                    else:
                        time.sleep(wait)

    def close(self):
        """Gives messages still waiting a short time to go out."""
        self.waiting.put(None)
        self.worker.join(15)
        if self.worker.is_alive():
            print("A phone message was not sent: no connection.")
