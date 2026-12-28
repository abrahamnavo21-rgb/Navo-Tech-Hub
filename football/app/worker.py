"""Background process: prepares uploads and analyses matches one at a time."""
import logging
import os
import shutil
import time

from . import db, media, store
from .vision import pipeline
from .vision.pipeline import VideoError

log = logging.getLogger("worker")


class Cancelled(Exception):
    pass


def handle(job, runner=pipeline.run):
    mid, folder, last = job["id"], db.folder(job["id"]), [0.0]

    def progress(f, msg=None):
        if time.time() - last[0] < 1.5:
            return
        last[0] = time.time()
        if not db.update(mid, only_if=[job["status"]], progress=round(float(f), 3), **({"message": msg} if msg else {})):
            raise Cancelled                       # match deleted while running
    try:
        if job["status"] == "preparing":
            info = media.prepare(folder, folder / job["file"], progress)
            db.update(mid, only_if=["preparing"], status="setup", info=info, file="video.mp4", progress=0, message="")
        else:
            res = runner(folder / "video.mp4", job["setup"], progress)
            if not db.match(mid):
                raise Cancelled
            store.save(folder, res)
            if not db.update(mid, only_if=["processing"], status="ready", progress=1, message="", edits={}):
                raise Cancelled
    except Cancelled:
        log.info("match %s was deleted while running", mid)
        if not db.match(mid):
            shutil.rmtree(folder, ignore_errors=True)
    except VideoError as e:                       # something the coach can fix
        back = "failed" if job["status"] == "preparing" else "setup"
        db.update(mid, only_if=[job["status"]], status=back, error=str(e), progress=0, message="")
    except Exception:
        log.exception("match %s failed", mid)
        db.update(mid, only_if=[job["status"]], status="failed" if job["status"] == "preparing" else "setup", progress=0, message="",
                  error="Something went wrong on our side while working on this video. Please try again.")


def main():
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(name)s %(message)s")
    db.init()
    db.requeue_interrupted()
    parent = os.getppid()
    while os.getppid() == parent:                 # stop when the server stops
        job = db.claim()
        if job:
            log.info("%s %s", job["status"], job["id"])
            handle(job)
        else:
            time.sleep(1.5)


if __name__ == "__main__":
    main()
