"""Runs queued analyses one at a time, each in its own process."""
import logging
import os
import subprocess
import sys
import threading

from . import config, db

log = logging.getLogger("matchlab")


class Runner(threading.Thread):
    def __init__(self):
        super().__init__(daemon=True, name="runner")
        self.stop = threading.Event()

    def run(self):
        db.requeue_running()        # left over from a restart; detection resumes from its checkpoint
        while not self.stop.is_set():
            try:
                mid = db.next_queued()
                if mid and db.move(mid, ["queued"], "running", error=None):
                    self.work(mid)
                    continue
            except Exception:
                log.exception("runner")
            self.stop.wait(1.0)

    def work(self, mid):
        root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
        with open(os.path.join(config.folder(mid), "log.txt"), "a") as out:
            proc = subprocess.Popen([sys.executable, "-m", "matchlab.pipeline", mid], cwd=root, stdout=out, stderr=out,
                                    env={**os.environ, "MATCH_DATA": config.DATA, "MATCH_MODELS": config.MODELS})
            while proc.poll() is None:
                m = db.match(mid)
                if self.stop.is_set() or m is None or m["status"] != "running" and proc.poll() is None:
                    # Finished jobs also leave "running"; give them a moment to exit by themselves.
                    try:
                        proc.wait(5 if m and m["status"] in ("ready", "failed") else 0.01)
                    except subprocess.TimeoutExpired:
                        proc.terminate()
                        proc.wait()
                    break
                self.stop.wait(0.5)
        if not self.stop.is_set():
            db.move(mid, ["running"], "failed", error="The analysis stopped unexpectedly. The server may be out of memory. Try again.")
