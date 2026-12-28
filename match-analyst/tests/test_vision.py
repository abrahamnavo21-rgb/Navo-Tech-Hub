"""Camera, tracking and the whole pipeline on a drawn video whose true positions are known."""
import json
import math
import os
import shutil

import cv2
import numpy as np
import pytest

from matchlab import camera, config, db, pipeline, pitch, tracker

SIZE = (1280, 720)
L, W = 105.0, 68.0


def view(pan, zoom=900):
    """Pitch -> image homography of a camera on a stand, 25 m behind the near touchline."""
    a, tilt = math.radians(pan), math.radians(20)
    fwd = np.array([math.sin(a) * math.cos(tilt), -math.cos(a) * math.cos(tilt), -math.sin(tilt)])
    right = np.array([math.cos(a), math.sin(a), 0.0])
    down = np.cross(right, fwd)      # y points at the camera, so the axes are left-handed
    R = np.stack((right, down, fwd))
    K = np.array([[zoom, 0, SIZE[0] / 2], [0, zoom, SIZE[1] / 2], [0, 0, 1]])
    centre = np.array([L / 2, W + 25, 18.0])
    P = K @ R @ np.column_stack((np.eye(3), -centre))
    return P[:, [0, 1, 3]]


rng = np.random.default_rng(3)
_tex = cv2.resize(rng.integers(0, 255, (140, 240), np.uint8), (1440, 840), interpolation=cv2.INTER_LINEAR)


def picture(H, people=(), ball=None):
    """Textured ground with pitch lines, and coloured boxes for players."""
    ground = cv2.merge((_tex // 5 + 20, _tex // 3 + 90, _tex // 5 + 20))
    to_ground = np.array([[6, 0, 400], [0, 6, 200], [0, 0, 1.0]])       # 6 texture pixels per metre
    img = cv2.warpPerspective(ground, H @ np.linalg.inv(to_ground), SIZE)
    for line in pitch.markings():
        dense = np.concatenate([np.linspace(a, b, 40) for a, b in zip(line[:-1], line[1:])])
        q = np.column_stack((dense, np.ones(len(dense)))) @ H.T
        for a, b in zip(q[:-1], q[1:]):
            if a[2] > 1 and b[2] > 1:
                cv2.line(img, *(tuple(int(v) for v in np.clip(p[:2] / p[2], -5000, 5000)) for p in (a, b)), (255, 255, 255), 2)
    boxes = []
    for x, y, colour in people:
        u, v = camera.project(H, [(x, y)])[0]
        h = 38
        box = (u - 7, v - h, 14, h)
        cv2.rectangle(img, (int(u - 7), int(v - h)), (int(u + 7), int(v)), colour, -1)
        if 8 < u < SIZE[0] - 8 and h < v < SIZE[1]:
            boxes.append((*box, 0.9))
    balls = []
    if ball is not None:
        u, v = camera.project(H, [ball])[0]
        cv2.circle(img, (int(u), int(v - 4)), 4, (255, 255, 255), -1)
        balls.append((u - 4, v - 8, 8, 8, 0.6))
    return img, np.array(boxes, np.float32).reshape(-1, 5), np.array(balls, np.float32).reshape(-1, 5)


def visible_marks(H, ids=None):
    out = []
    for k, (_, x, y) in pitch.landmarks().items():
        u, v = camera.project(H, [(x, y)])[0]
        w = H[2] @ (x, y, 1)
        if w > 0 and 0 < u < SIZE[0] and 0 < v < SIZE[1] and (ids is None or k in ids):
            out.append({"id": k, "at": [float(u), float(v)]})
    return out


def test_calibration_recovers_the_view():
    H = view(12)
    marks = visible_marks(H)
    assert len(marks) >= 5
    where = pitch.landmarks()
    fit, error, _ = camera.calibrate([m["at"] for m in marks], [where[m["id"]][1:] for m in marks], SIZE)
    assert error < 0.01
    back = camera.project(fit, camera.project(H, [(60, 30)]))[0]
    assert back == pytest.approx((60, 30), abs=0.05)


def test_calibration_refuses_bad_points():
    H = view(0)
    where = pitch.landmarks()
    marks = visible_marks(H)
    on_line = [m for m in marks if m["id"] in ("half_far", "half_near", "circle_far", "circle_near", "centre")]
    with pytest.raises(camera.CalibrationError):
        camera.calibrate([m["at"] for m in on_line], [where[m["id"]][1:] for m in on_line], SIZE)
    with pytest.raises(camera.CalibrationError):
        camera.calibrate([m["at"] for m in marks[:3]], [where[m["id"]][1:] for m in marks[:3]], SIZE)
    mirrored = [where[m["id"]][1:] for m in marks]
    with pytest.raises(camera.CalibrationError):
        camera.calibrate([m["at"] for m in marks], [(L - x, y) for x, y in mirrored], SIZE)


def test_camera_is_followed_through_a_pan():
    reg = camera.Registrar()
    angles = np.linspace(-14, 14, 25)
    regs = [reg.add(picture(view(a))[0], np.zeros((0, 5))) for a in angles]
    assert reg.components == 1 and None not in regs
    homographies = camera.to_pitch(regs, [(regs[0], np.linalg.inv(view(angles[0])))], SIZE)
    for a, H in zip(angles, homographies):
        truth = camera.project(np.linalg.inv(view(a)), [(640, 420)])[0]
        assert camera.project(H, [(640, 420)])[0] == pytest.approx(truth, abs=1.0)


def test_ball_path_ignores_false_sightings():
    t = np.arange(100) / 5
    seen = []
    r = np.random.default_rng(1)
    for i in range(100):
        c = [(20 + i * 0.6, 30.0, 0.5)] if i % 4 else []
        c.append((*r.uniform((0, 0), (105, 68)), 0.12))
        seen.append(np.array(c))
    ball, found = tracker.follow_ball(seen, t, L, W)
    off = np.abs(ball - np.column_stack((20 + np.arange(100) * 0.6, np.full(100, 30.0)))).max(1)
    assert np.mean(off[np.isfinite(off)] < 1) > 0.9
    assert found.mean() > 0.6


def test_teams_are_split_by_shirt_and_referee_is_left_out():
    def track(hex_colour, n=40):
        lab = tracker.hex_to_lab(hex_colour)
        return tracker._Track(0, list(range(n)), [np.zeros(2)] * n, [lab] * n, np.zeros(2))
    tracks = [track(c) for c in ["#e8e8e8"] * 5 + ["#b03030"] * 5 + ["#101010"]]
    labels, _ = tracker.sort_teams(tracks, "#ffffff", "#ff0000")
    assert labels.tolist() == [0] * 5 + [1] * 5 + [2]


@pytest.fixture(scope="module")
def drawn_match(tmp_path_factory):
    """Seven seconds: two teams jog, the ball goes from one red player to another."""
    path = str(tmp_path_factory.mktemp("v") / "match.mp4")
    out = cv2.VideoWriter(path, cv2.VideoWriter_fourcc(*"mp4v"), 10, SIZE)
    truth = []
    red, blue = (40, 40, 220), (220, 60, 40)
    for i in range(70):
        s = i / 10
        reds = [(38 + 6 * k + 1.5 * s, 20 + 7 * (k % 4)) for k in range(5)]
        blues = [(41 + 6 * k - 1.0 * s, 24 + 7 * (k % 4)) for k in range(5)]
        a, b = np.array(reds[0]), np.array(reds[2])
        f = np.clip((s - 2.5) / 1.2, 0, 1)
        ball = a * (1 - f) + b * f + (0.3, 0.2)
        frame, boxes, balls = picture(view(-4 + s), [(x, y, red) for x, y in reds] + [(x, y, blue) for x, y in blues], ball)
        truth.append((boxes, balls))
        out.write(frame)
    out.release()
    return path, truth


def test_pipeline_from_video_file_to_report(drawn_match):
    path, truth = drawn_match
    db.init()
    coach = db.add_coach("pipe@example.com", "x" * 12)
    mid = db.add_match(coach, "Reds", "Blues", "2026-01-02", 1)
    folder = config.folder(mid)
    os.makedirs(folder)
    shutil.copy(path, os.path.join(folder, "video"))
    info = pipeline.probe(os.path.join(folder, "video"))
    assert (info["width"], info["height"]) == SIZE
    setup = {"length": L, "width": W, "kit_ours": "#dc2828", "kit_theirs": "#283cdc", "direction": 1, "model": "fast",
             "calibrations": [{"t": 3.0, "points": visible_marks(view(-1))}]}
    db.update(mid, setup=setup, status="running", **info)

    def detector(frame):        # the drawn boxes stand in for the neural network
        i = detector.at
        detector.at += 2
        return truth[min(i, 69)]
    detector.at = 0
    pipeline.run(mid, detector)
    result = json.load(open(os.path.join(folder, "result.json")))
    assert sum(p["team"] == 0 for p in result["players"]) == 5
    assert sum(p["team"] == 1 for p in result["players"]) == 5
    assert result["quality"]["located"] == 100
    for p in result["players"]:
        expected = 1.5 if p["team"] == 0 else 1.0
        assert p["distance"] / (p["minutes"] * 60) == pytest.approx(expected, abs=0.35)
    good = [p for p in result["passes"] if p["team"] == 0]
    assert len(good) == 1 and good[0]["ok"] and good[0]["length"] == pytest.approx(18.5, abs=4)


def test_probe_refuses_other_files(tmp_path):
    f = tmp_path / "notes.mp4"
    f.write_text("not a video")
    with pytest.raises(pipeline.UserError):
        pipeline.probe(str(f))
