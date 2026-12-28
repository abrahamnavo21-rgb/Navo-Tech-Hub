"""Video -> player tracks and ball path in metres."""
import cv2
import numpy as np

from ..config import ANALYSIS_FPS
from ..pitch import landmarks, project
from . import teams
from .ball import BallFocus, ball_path
from .camera import Camera
from .detector import Detector, merge_balls
from .tracker import Tracker, stitch


class VideoError(ValueError):
    """A problem the coach can act on. Shown to them as written."""


def probe(path):
    cap = cv2.VideoCapture(str(path))
    try:
        ok, frame = cap.read()
        fps, n = cap.get(cv2.CAP_PROP_FPS), cap.get(cv2.CAP_PROP_FRAME_COUNT)
        if not ok or not 5 <= fps <= 250 or n < fps:
            raise VideoError("This file could not be read as a video. Try exporting it as MP4.")
        h, w = frame.shape[:2]
        if w < 640 or w < h:
            raise VideoError("The video must be landscape and at least 640 pixels wide.")
        return dict(width=w, height=h, fps=fps, duration=n / fps)
    finally:
        cap.release()


def grab_frame(path, t):
    cap = cv2.VideoCapture(str(path))
    try:
        fps = cap.get(cv2.CAP_PROP_FPS) or 25
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(round(t * fps)))
        ok, frame = cap.read()
        return frame if ok else None
    finally:
        cap.release()


def nearest_box(boxes, x, y):
    """The player box under (or just beside) a click."""
    best = None
    for b in boxes:
        dx = max(b[0] - x, 0, x - b[2])
        dy = max(b[1] - y, 0, y - b[3])
        d = np.hypot(dx, dy)
        if d < 0.4 * (b[3] - b[1]) and (best is None or d < best[0]):
            best = (d, b)
    return None if best is None else best[1]


def read_setup(setup, path, det, L, W, size):
    """Turn the coach's clicks into a seeded camera and team colours."""
    marks = landmarks(L, W)
    cam, anchors, refs = Camera(*size, L, W), [], {r: [] for r in teams.ROLES}
    for view in sorted(setup["views"], key=lambda v: v["t"]):
        frame = grab_frame(path, view["t"])
        if frame is None:
            raise VideoError("A marked frame could not be read again from the video.")
        players = det(frame)[0]
        boxes = players[players[:, 4] > 0.35][:, :4]
        if view.get("points"):
            uv = [(p["x"], p["y"]) for p in view["points"]]
            xy = [marks[p["key"]][1:] for p in view["points"]]
            try:
                score, err = cam.calibrate(frame, boxes, uv, xy, view["t"])
            except ValueError as e:
                raise VideoError(str(e)) from e
            anchors.append((view["t"], cam.pose, score, err))
        for p in view.get("players", []):
            b = nearest_box(boxes, p["x"], p["y"])
            c = None if b is None else teams.colour(frame, b)
            if c is not None:
                refs[p["role"]].append(c)
    if not anchors:
        raise VideoError("Mark the pitch on at least one frame.")
    if not refs["own"] or not refs["opp"]:
        raise VideoError("Click at least one of your players and one opponent.")
    return cam, anchors, refs


def run(path, setup, progress=lambda f, msg: None, detector=None, fps=None):
    info = probe(path)
    L, W = float(setup.get("length", 105)), float(setup.get("width", 68))
    fps = fps or ANALYSIS_FPS
    dt = 1 / fps
    progress(0.0, "Preparing")
    det = detector or Detector(int(setup.get("tiles", 2)))
    cam, anchors, refs = read_setup(setup, path, det, L, W, (info["width"], info["height"]))
    cam.pose = cam.prev = cam.last = None        # start by finding the first frame's view
    cam.last_key = -99
    todo = list(anchors)

    focus = BallFocus(L, W)
    tracker, balls, valid, crops, views = Tracker(), [], [], {}, []
    cap = cv2.VideoCapture(str(path))
    start, end = float(setup.get("start", 0)), float(setup.get("end") or info["duration"])
    if start > 1:
        cap.set(cv2.CAP_PROP_POS_FRAMES, int(start * info["fps"]))
    i, half, boxes = int(start * info["fps"]) if start > 1 else 0, 0, np.zeros((0, 4))
    tick0 = i / info["fps"]
    try:
        while cap.grab():
            t = i / info["fps"]
            i += 1
            if t > end:
                break
            # two camera updates for each detection: fast pans need the extra look
            if t + 1e-6 < tick0 + half * dt / 2:
                continue
            ok, frame = cap.retrieve()
            if not ok:
                continue
            full = half % 2 == 0
            half += 1
            if not full:
                cam.step(frame, boxes + [-12, -6, 12, 6] if len(boxes) else boxes, t, quick=True)
                continue
            players, ball = det(frame)
            boxes = players[players[:, 4] > 0.3][:, :4]
            H = cam.step(frame, boxes, t)
            while todo and t >= todo[0][0] - dt / 2:       # trust the coach's own marks
                a = todo.pop(0)
                if abs(t - a[0]) <= dt:
                    cam.pose, cam.last = a[1], (a[1], t)
                    H = np.linalg.inv(cam.H(cam.pose)) @ cam.S
            valid.append((t, H is not None))
            views.append(np.full((3, 3), np.nan) if H is None else np.linalg.inv(H))
            if H is None:
                balls.append((t, np.zeros((0, 3))))
            else:
                feet = project(H, np.c_[(players[:, 0] + players[:, 2]) / 2, players[:, 3]])
                on = np.isfinite(feet).all(1) & (feet > -1.5).all(1) & (feet[:, 0] < L + 1.5) & (feet[:, 1] < W + 1.5)
                players, feet = players[on], feet[on]
                cols = [teams.colour(frame, b) for b in players]
                tracker.update(t, feet, players[:, 4], cols, players[:, :4])
                Hi = np.linalg.inv(H)
                look = focus.target(t, (info["width"], info["height"]), lambda p: project(Hi, [p])[0])
                ball = merge_balls(np.concatenate([ball, det.zoom(frame, *look)]))
                ball = np.c_[project(H, ball[:, :2]), ball[:, 2]]
                balls.append((t, ball[np.isfinite(ball).all(1)]))
                focus.update(t, balls[-1][1])
                _keep_crops(frame, tracker.live, t, crops)
            if len(valid) % 10 == 0:
                done = (t - start) / max(1e-6, end - start)
                progress(0.02 + 0.93 * min(1, done), "Tracking players and ball")
    finally:
        cap.release()

    seen = np.mean([v for _, v in valid]) if valid else 0
    if seen < 0.15:
        raise VideoError("The pitch could only be followed in a small part of this video. "
                         "Mark the pitch on more frames, or use a clip filmed from one spot with the lines visible.")
    progress(0.96, "Sorting teams")
    half_t = setup.get("second_half")
    first_left = bool(setup.get("attack_right_first", True))     # attacking right = defending left

    def defends_left(t):
        return first_left if half_t is None or t < half_t else not first_left

    tracks = tracker.finish()
    teams.assign(tracks, refs, L)
    teams.rescue_keepers(tracks, defends_left, L, W)
    groups = stitch([k for k in tracks if k["team"]])
    t, bx, by, bs = ball_path(balls, L, W, dt)
    keep = [k for k in groups if k["t"][-1] - k["t"][0] >= 1.0]
    return dict(
        info=info, L=L, W=W, dt=dt, t=t, valid=np.array([v for _, v in valid]),
        ball=np.c_[bx, by], ball_seen=bs, view=np.array(views, np.float32), defends_left=np.array([defends_left(v) for v in t]),
        tracks=[dict(id=k["id"], team=k["team"], role=k["role"], t=np.array(k["t"]),
                     xy=np.c_[k["x"], k["y"]], box=np.array(k["box"])) for k in keep],
        crops={k["id"]: crops[k["id"]][1] for k in keep if k["id"] in crops},
        calibration=[dict(t=a[0], match=a[2], error_px=a[3]) for a in anchors],
    )


def _keep_crops(frame, live, t, crops):
    """Remember the clearest picture of each player, for naming them later."""
    for k in live:
        if k["t"][-1] != t:
            continue
        x1, y1, x2, y2 = k["box"][-1]
        q = (y2 - y1) * k["s"][-1]
        if q > 1.15 * crops.get(k["id"], (0,))[0] and x1 > 2 and x2 < frame.shape[1] - 2:
            p = frame[max(0, int(y1) - 4):int(y2) + 4, max(0, int(x1) - 6):int(x2) + 6]
            if p.size:
                p = cv2.resize(p, (int(p.shape[1] * 160 / p.shape[0]), 160))
                crops[k["id"]] = (q, cv2.imencode(".jpg", p, [cv2.IMWRITE_JPEG_QUALITY, 80])[1].tobytes())
