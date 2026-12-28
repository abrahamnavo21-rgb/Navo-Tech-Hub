"""Video file in, analysis out. Runs as its own process: python -m matchlab.pipeline <match id>

Detection is slow and depends only on the video, so its result is kept. Changing
the calibration, kit colours or player names afterwards takes seconds."""
import json
import os
import pickle
import shutil
import subprocess
import sys
import time

import cv2
import numpy as np

from . import camera, config, db, pitch, tracker
from .analysis import analyse

ANALYSIS_HZ = 5
SAVE_EVERY = 60     # seconds between checkpoints


class UserError(Exception):
    """A problem the coach can fix; the message is shown to them."""


def probe(path):
    """Checks that a file is a video. Returns width, height, duration, codec."""
    try:
        out = subprocess.run(
            ["ffprobe", "-v", "error", "-protocol_whitelist", "file", "-select_streams", "v:0", "-show_entries",
             "stream=codec_name,width,height,pix_fmt:format=duration,format_name", "-of", "json", path],
            capture_output=True, text=True, timeout=60, check=True).stdout
        info = json.loads(out)
        s = info["streams"][0]
        seconds = float(info["format"]["duration"])
    except (subprocess.SubprocessError, KeyError, IndexError, ValueError):
        raise UserError("This file could not be read as a video. Use MP4, MOV, MKV or WebM.") from None
    if seconds < 5:
        raise UserError("The video is shorter than 5 seconds.")
    cap = cv2.VideoCapture(path)
    ok, frame = cap.read()
    cap.release()
    if not ok:
        raise UserError("The video could not be decoded. Export it as H.264 MP4 and upload it again.")
    h, w = frame.shape[:2]      # after rotation, which phones use
    if min(w, h) < 360:
        raise UserError("The video is too small to find players. Use at least 720p, and preferably 1080p.")
    playable = s["codec_name"] == "h264" and s.get("pix_fmt") in ("yuv420p", "yuvj420p") and "mp4" in info["format"]["format_name"]
    return {"width": w, "height": h, "seconds": seconds, "playable": playable}


def grab_frame(path, seconds):
    cap = cv2.VideoCapture(path)
    cap.set(cv2.CAP_PROP_POS_MSEC, max(0.0, seconds) * 1000)
    ok, frame = cap.read()
    cap.release()
    if not ok:
        raise UserError("There is no picture at that time in the video.")
    return frame


def _save(path, value):
    with open(path + ".part", "wb") as f:
        pickle.dump(value, f, protocol=5)
    os.replace(path + ".part", path)


def _load(path):
    with open(path, "rb") as f:     # written only by this module
        return pickle.load(f)


def detect(video, folder, spans, kind, report, detector=None):
    """Finds people and ball in every analysed frame, and registers the camera."""
    done, saved = os.path.join(folder, "detections.pkl"), os.path.join(folder, "checkpoint.pkl")
    key = (spans, kind, ANALYSIS_HZ)
    if os.path.exists(done):
        data = _load(done)
        if data["key"] == key:
            return data
    frames, reg, start_after = [], camera.Registrar(), -1.0
    if os.path.exists(saved):
        data = _load(saved)
        if data["key"] == key:
            frames, reg = data["frames"], data["registrar"]
            start_after = frames[-1]["t"] if frames else -1.0
    if detector is None:
        from .detector import Detector, model_path
        detector = Detector(model_path(kind, config.MODELS))
    total = sum(b - a for a, b in spans)
    began, last_save, last_report = time.time(), time.time(), 0.0
    def covered(now):
        return sum(min(max(now - a, 0), b - a) for a, b in spans)
    resumed = covered(start_after)
    for a, b in spans:
        cap = cv2.VideoCapture(video)
        begin = max(a, start_after)
        if begin > 1:
            cap.set(cv2.CAP_PROP_POS_MSEC, begin * 1000)
        next_t = begin if start_after < a else start_after + 0.9 / ANALYSIS_HZ
        while cap.grab():
            now = cap.get(cv2.CAP_PROP_POS_MSEC) / 1000
            if now > b:
                break
            if now + 1e-3 < next_t:
                continue
            ok, frame = cap.retrieve()
            if not ok:
                continue
            next_t = max(next_t + 1 / ANALYSIS_HZ, now + 0.5 / ANALYSIS_HZ)
            people, balls = detector(frame)
            size = (frame.shape[1], frame.shape[0])
            colours = np.array([tracker.shirt_colour(frame, p) for p in people], np.float32).reshape(-1, 3)
            frames.append({"t": now, "people": people, "balls": balls, "colours": colours, "reg": reg.add(frame, people), "size": size})
            if time.time() - last_report > 2:
                last_report = time.time()
                part = covered(now) / total
                fresh = covered(now) - resumed
                left = (total - covered(now)) * (time.time() - began) / fresh if fresh > 3 else None
                report("Finding players and the ball", 0.02 + 0.9 * part, left)
            if time.time() - last_save > SAVE_EVERY:
                last_save = time.time()
                _save(saved, {"key": key, "frames": frames, "registrar": reg})
        cap.release()
    if len(frames) < 10:
        raise UserError("No usable pictures were found in the chosen part of the video.")
    data = {"key": key, "frames": frames, "registrar": reg}
    _save(done, data)
    if os.path.exists(saved):
        os.remove(saved)
    return data


def solve(video, data, setup):
    """Detections + the coach's setup -> Tracking."""
    frames = data["frames"]
    size = frames[0]["size"]
    marks = pitch.landmarks(setup["length"], setup["width"])
    fitted = []
    for c in setup["calibrations"]:
        H, _, _ = camera.calibrate([p["at"] for p in c["points"]], [marks[p["id"]][1:] for p in c["points"]], size)
        # The marked frame may lie between two analysed ones, so register it by itself.
        frame = grab_frame(video, c["t"])
        i = min(range(len(frames)), key=lambda i: abs(frames[i]["t"] - c["t"]))
        reg = data["registrar"]
        near = [k for k in reg.keyframes if frames[i]["reg"] is not None and k[0] == frames[i]["reg"][0]]
        found = _register(reg, frame, near) or _register(reg, frame, reg.keyframes)
        if found is not None:
            fitted.append((found, H))
    if not fitted:
        raise UserError("The frame you marked does not look like the rest of the video. Mark the pitch on a normal wide view.")
    homographies = camera.to_pitch([f["reg"] for f in frames], fitted, size)
    tr = tracker.build(frames, homographies, setup)
    if tr.located < 0.05:
        raise UserError("Almost none of the video could be placed on the pitch. Mark the pitch on another frame, from the main camera view.")
    if len(tr.team) < 4:
        raise UserError("Too few players were found on the pitch. Check the marked points and the shirt colours.")
    return tr, homographies


def _register(reg, frame, keyframes):
    pts, desc = reg._features(frame, np.zeros((0, 5)))
    best = None
    for k in keyframes:
        H = reg._match(pts, desc, k[2], k[3])
        if H is not None:
            full = k[1] @ H
            gap = reg._distance(full, k[1])
            if best is None or gap < best[0]:
                best = (gap, (k[0], full @ np.diag([reg.scale, reg.scale, 1.0])))
    return best and best[1]


def player_keys(tr):
    return [("A" if t == 0 else "B") + str(s) for t, s in zip(tr.team, tr.source)]


def overlap(a, b):
    """Frames in which two tracks are both visible and clearly apart."""
    d = np.linalg.norm(a - b, axis=1)
    return int((np.isfinite(d) & (d > 3)).sum())


def apply_names(tr, names):
    """Merges tracks the coach gave the same shirt number, and drops ones marked as not a player.

    names: key -> {number, name, ignore}. Returns (Tracking, labels)."""
    groups, order = {}, []
    for n, key in enumerate(player_keys(tr)):
        info = names.get(key, {})
        if info.get("ignore"):
            continue
        number = str(info.get("number") or "")
        gid = (int(tr.team[n]), number) if number else key
        if gid not in groups:
            groups[gid] = []
            order.append(gid)
        groups[gid].append((n, key, info))
    xy, team, keeper, source, labels = [], [], [], [], []
    for gid in order:
        members = sorted(groups[gid], key=lambda m: -np.isfinite(tr.xy[m[0], :, 0]).sum())
        path = tr.xy[members[0][0]].copy()
        for n, _, _ in members[1:]:
            empty = ~np.isfinite(path[:, 0])
            path[empty] = tr.xy[n][empty]
        n, key, info = members[0]
        name = next((m[2]["name"] for m in members if m[2].get("name")), "")
        number = str(info.get("number") or "")
        xy.append(path), team.append(tr.team[n]), source.append(tr.source[n])
        keeper.append(any(tr.keeper[m[0]] for m in members))
        labels.append({"key": key, "keys": [m[1] for m in members], "number": number, "name": name,
                       "label": name or (f"No. {number}" if number else f"Track {key}")})
    out = tracker.Tracking(tr.t, np.array(xy, np.float32).reshape(-1, len(tr.t), 2), np.array(team, int), np.array(keeper, bool),
                           tr.ball, tr.ball_seen, tr.direction, tr.period, tr.length, tr.width, tr.located, source)
    return out, labels


def thumbnails(video, folder, frames, homographies, tr, limit=80):
    """A picture of each tracked player, so the coach can recognise them."""
    os.makedirs(os.path.join(folder, "faces"), exist_ok=True)
    wanted = {}
    keys = player_keys(tr)
    longest = sorted(range(len(keys)), key=lambda n: -np.isfinite(tr.xy[n, :, 0]).sum())[:limit]
    for n in longest:
        best = None
        for i in np.flatnonzero(np.isfinite(tr.xy[n, :, 0]))[::5]:
            H, p = homographies[i], frames[i]["people"]
            if H is None or not len(p):
                continue
            feet = camera.project(H, np.column_stack((p[:, 0] + p[:, 2] / 2, p[:, 1] + p[:, 3])))
            d = np.linalg.norm(feet - tr.xy[n, i], axis=1)
            j = int(np.nanargmin(np.where(np.isfinite(d), d, 1e9)))
            if d[j] < 1.0 and (best is None or p[j, 3] > best[0]):
                best = (p[j, 3], i, p[j])
        if best:
            wanted.setdefault(best[1], []).append((keys[n], best[2]))
    for i, boxes in sorted(wanted.items()):
        try:
            frame = grab_frame(video, frames[i]["t"])
        except UserError:
            continue
        for key, (x, y, w, h, _) in boxes:
            pad = 0.25 * h
            crop = frame[max(0, int(y - pad / 2)):int(y + h + pad / 2), max(0, int(x + w / 2 - h * 0.5)):int(x + w / 2 + h * 0.5)]
            if crop.size:
                cv2.imwrite(os.path.join(folder, "faces", key + ".jpg"), cv2.resize(crop, (160, 200), interpolation=cv2.INTER_CUBIC))


def store(folder, tr, result):
    np.save(os.path.join(folder, "xy.npy"), tr.xy)
    np.savez(os.path.join(folder, "rest.npz"), t=tr.t, ball=tr.ball)
    tmp = os.path.join(folder, "result.json.part")
    with open(tmp, "w") as f:
        json.dump(result, f, allow_nan=False)
    os.replace(tmp, tmp[:-5])


def list_tracks(folder, tr):
    """Every tracked person, for the screen where the coach gives them names."""
    rows = []
    for n, key in enumerate(player_keys(tr)):
        seen = np.flatnonzero(np.isfinite(tr.xy[n, :, 0]))
        rows.append({"key": key, "team": int(tr.team[n]), "keeper": bool(tr.keeper[n]), "seconds": round(len(seen) * tr.dt),
                     "first": round(float(tr.t[seen[0]]), 1), "last": round(float(tr.t[seen[-1]]), 1),
                     "face": os.path.exists(os.path.join(folder, "faces", key + ".jpg"))})
    rows.sort(key=lambda r: -r["seconds"])
    with open(os.path.join(folder, "tracks.json"), "w") as f:
        json.dump(rows, f)


def clashes(tr, names):
    """Shirt numbers given to two people who are on the pitch in different places at once."""
    keys, out = player_keys(tr), []
    groups = {}
    for n, key in enumerate(keys):
        info = names.get(key, {})
        if info.get("number") and not info.get("ignore"):
            groups.setdefault((int(tr.team[n]), str(info["number"])), []).append(n)
    for (_, number), members in groups.items():
        for i, a in enumerate(members):
            for b in members[i + 1:]:
                if overlap(tr.xy[a], tr.xy[b]) * tr.dt > 2:
                    out.append((number, keys[a], keys[b]))
    return out


def finish(folder, tr, names):
    """Applies names, analyses and saves. Fast enough to run on every rename."""
    named, labels = apply_names(tr, names)
    result = analyse(named, labels)
    store(folder, named, result)
    return result


def make_sample(folder):
    from .sim import sample
    tr, _, numbers = sample()
    _save(os.path.join(folder, "tracking.pkl"), tr)
    names = {k: {"number": str(n)} for k, n in zip(player_keys(tr), numbers)}
    finish(folder, tr, names)
    list_tracks(folder, tr)
    return names


def spans_of(match, setup):
    a = setup.get("start") or 0.0
    b = min(setup.get("end") or match["seconds"], match["seconds"])
    if setup.get("second_half"):
        rest = setup.get("half_end") or setup["second_half"]
        return [(a, min(rest, setup["second_half"])), (setup["second_half"], b)]
    return [(a, b)]


def run(match_id, detector=None):
    match = db.match(match_id)
    folder, setup = config.folder(match_id), match["setup"]
    video = os.path.join(folder, "video")
    def report(stage, part, left=None):
        db.update(match_id, stage=stage, progress=round(part, 4), seconds_left=left)
    report("Starting", 0.01)
    data = detect(video, folder, spans_of(match, setup), setup.get("model", "fast"), report, detector)
    report("Tracking players", 0.93)
    tr, homographies = solve(video, data, setup)
    old = os.path.join(folder, "tracking.pkl")
    if os.path.exists(old) and player_keys(_load(old)) != player_keys(tr):
        db.update(match_id, names={})       # tracks changed, so old names no longer point at the same people
        match["names"] = {}
    _save(old, tr)
    report("Studying the match", 0.96)
    finish(folder, tr, match["names"])
    shutil.rmtree(os.path.join(folder, "faces"), ignore_errors=True)
    thumbnails(video, folder, data["frames"], homographies, tr)
    list_tracks(folder, tr)
    if not match["playable"] and not os.path.exists(os.path.join(folder, "play.mp4")):
        report("Preparing the video for playback", 0.98)
        part = os.path.join(folder, "play.part.mp4")
        done = subprocess.run(["ffmpeg", "-v", "error", "-y", "-protocol_whitelist", "file", "-i", video, "-map", "0:v:0",
                               "-vf", "scale=-2:'min(720,ih)'", "-c:v", "libx264", "-preset", "ultrafast", "-crf", "27", "-pix_fmt",
                               "yuv420p", "-movflags", "+faststart", part], capture_output=True)
        if done.returncode == 0:
            os.replace(part, os.path.join(folder, "play.mp4"))


def main():
    match_id = sys.argv[1]
    try:
        run(match_id)
        db.move(match_id, ["running"], "ready", stage="", progress=1, seconds_left=None, error=None)
    except (UserError, camera.CalibrationError) as e:
        db.move(match_id, ["running"], "failed", error=str(e))
    except Exception:
        import traceback
        traceback.print_exc()
        db.move(match_id, ["running"], "failed", error="Something went wrong while analysing this video. Try again; if it keeps failing, the server log has the details.")
        sys.exit(1)


if __name__ == "__main__":
    main()
