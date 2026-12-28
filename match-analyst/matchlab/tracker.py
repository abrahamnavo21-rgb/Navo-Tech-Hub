"""Links detections into player tracks, sorts them into teams, and follows the ball.
Everything here works in pitch metres."""
from dataclasses import dataclass, field

import cv2
import numpy as np
from scipy.optimize import linear_sum_assignment

from .camera import project

MARGIN = 2.0            # metres outside the lines still counted as on the pitch
MAX_SPEED = 9.5         # m/s, for linking a player between frames
OURS, THEIRS, OTHER = 0, 1, 2


def shirt_colour(frame, box):
    """Median shirt colour (OpenCV Lab) of a detected person."""
    x, y, w, h = box[:4]
    patch = frame[max(0, int(y + 0.2 * h)):int(y + 0.45 * h) + 1, max(0, int(x + 0.32 * w)):int(x + 0.68 * w) + 1]
    if patch.size == 0:
        return np.zeros(3, np.float32)
    lab = cv2.cvtColor(patch, cv2.COLOR_BGR2LAB).reshape(-1, 3)
    return np.median(lab, axis=0).astype(np.float32)


def hex_to_lab(value):
    rgb = [int(value[i:i + 2], 16) for i in (1, 3, 5)]
    return cv2.cvtColor(np.uint8([[rgb[::-1]]]), cv2.COLOR_BGR2LAB)[0, 0].astype(np.float32)


def colour_distance(a, b):
    # Brightness counts for less than hue: half the pitch may be in shadow.
    return np.linalg.norm((np.asarray(a) - np.asarray(b)) * (0.55, 1, 1), axis=-1)


@dataclass
class Tracking:
    """Positions of every player and the ball over time."""
    t: np.ndarray                   # (T,) seconds in the video
    xy: np.ndarray                  # (N, T, 2) metres, NaN when not visible
    team: np.ndarray                # (N,) OURS or THEIRS
    keeper: np.ndarray              # (N,) bool
    ball: np.ndarray                # (T, 2) metres, NaN when unknown
    ball_seen: np.ndarray           # (T,) bool: detected rather than filled in
    direction: np.ndarray           # (T,) +1 when our team attacks towards x = length
    period: np.ndarray              # (T,) 1 or 2
    length: float = 105.0
    width: float = 68.0
    located: float = 1.0            # share of frames placed on the pitch
    source: list = field(default_factory=list)   # track id per player

    @property
    def dt(self):
        return float(np.median(np.diff(self.t))) if len(self.t) > 1 else 0.2


@dataclass
class _Track:
    first: int
    frames: list
    points: list
    colours: list
    vel: np.ndarray


def link(points, colours, times, periods):
    """Frame-to-frame linking, then joining of broken pieces.

    points[i]: (n, 2) metres; colours[i]: (n, 3). Returns a list of _Track."""
    live, done = [], []
    for i, (pts, cols) in enumerate(zip(points, colours)):
        if i and periods[i] != periods[i - 1]:
            done += live
            live = []
        if pts is None:
            continue
        keep = []
        for tr in live:
            (keep if times[i] - times[tr.frames[-1]] <= 1.6 else done).append(tr)
        live = keep
        used = set()
        if live and len(pts):
            gap = np.array([times[i] - times[t.frames[-1]] for t in live])
            last = np.array([t.points[-1] for t in live])
            vel = np.array([t.vel for t in live])
            guess = last + vel * np.minimum(gap, 0.6)[:, None]
            dist = np.linalg.norm(guess[:, None] - pts[None], axis=2)
            jump = np.linalg.norm(last[:, None] - pts[None], axis=2)
            shade = np.array([np.median(t.colours[-15:], axis=0) for t in live])
            tint = colour_distance(shade[:, None], cols[None])
            cost = dist + np.minimum(tint, 80) * 0.05
            limit = MAX_SPEED * gap[:, None] + 1.2
            cost[jump > limit] = 1e6
            for a, b in zip(*linear_sum_assignment(cost)):
                if cost[a, b] >= 1e6 or cost[a, b] > 6:
                    continue
                tr, g = live[a], gap[a]
                step = (pts[b] - tr.points[-1]) / max(g, 1e-3)
                tr.vel = 0.6 * tr.vel + 0.4 * np.clip(step, -9, 9)
                tr.frames.append(i)
                tr.points.append(pts[b])
                tr.colours.append(cols[b])
                used.add(b)
        for b in range(len(pts)):
            if b not in used:
                live.append(_Track(i, [i], [pts[b]], [cols[b]], np.zeros(2)))
    done += live
    return [t for t in done if times[t.frames[-1]] - times[t.frames[0]] >= 0.8 and len(t.frames) >= 4]


def sort_teams(tracks, kit_ours, kit_theirs):
    """Team per track from shirt colour. Returns (labels, distance to nearest kit)."""
    colours = np.array([np.median(t.colours, axis=0) for t in tracks]).reshape(-1, 3)
    weight = np.array([len(t.frames) for t in tracks], float)
    centres = np.array([hex_to_lab(kit_ours), hex_to_lab(kit_theirs)], float)
    labels = np.full(len(tracks), OTHER)
    if not len(tracks):
        return labels, colours
    # Kit colours picked by eye differ from what the camera records, so refine them.
    for _ in range(12):
        d = colour_distance(colours[:, None], centres[None])
        near = d.argmin(1)
        new = centres.copy()
        for k in (0, 1):
            mine = near == k
            if mine.any():
                cut = np.percentile(d[mine, k], 75)
                core = mine & (d[:, k] <= cut)
                new[k] = np.average(colours[core], axis=0, weights=weight[core])
        if np.allclose(new, centres, atol=0.1):
            break
        centres = new
    d = colour_distance(colours[:, None], centres[None])
    near = d.argmin(1)
    best = d.min(1)
    between = float(colour_distance(centres[0], centres[1]))
    for k in (0, 1):
        mine = near == k
        if mine.any():
            spread = np.median(best[mine])
            labels[mine & (best < min(0.5 * between, max(18.0, 3.5 * spread)))] = k
    return labels, colours


def join(tracks, labels, times, periods, max_gap=8.0):
    """Joins pieces of the same player across short disappearances."""
    order = sorted(range(len(tracks)), key=lambda i: tracks[i].frames[0])
    ends = [t.frames[-1] for t in tracks]
    pairs = []
    for a in order:
        ta = tracks[a]
        for b in order:
            tb = tracks[b]
            gap = times[tb.frames[0]] - times[ta.frames[-1]]
            if gap <= 0:
                continue
            if gap > max_gap:
                break           # sorted by start time, so every later piece is further away
            if labels[a] != labels[b] or periods[ends[a]] != periods[tb.frames[0]]:
                continue
            guess = ta.points[-1] + ta.vel * min(gap, 1.0)
            off = float(np.linalg.norm(guess - tb.points[0]))
            reach = 2.0 + 3.5 * gap
            if off > min(reach, 16):
                continue
            tint = float(colour_distance(np.median(ta.colours, axis=0), np.median(tb.colours, axis=0)))
            pairs.append((off + 0.8 * gap + 0.08 * tint, a, b))
    pairs.sort()
    after, before = {}, {}
    for _, a, b in pairs:
        if a not in after and b not in before:
            after[a], before[b] = b, a
    groups = []
    for i in order:
        if i in before:
            continue
        chain = [i]
        while chain[-1] in after:
            chain.append(after[chain[-1]])
        groups.append(chain)
    return groups


def smooth_path(xy, dt, window=0.8):
    """Moving average over visible points: removes the jitter of detection boxes."""
    n = max(1, int(round(window / dt)) // 2)
    if n == 0 or len(xy) < 3:
        return xy
    kernel = np.hanning(2 * n + 3)[1:-1]
    seen = np.isfinite(xy[:, 0]).astype(float)
    total = np.convolve(seen, kernel, "same")
    out = np.full_like(xy, np.nan)
    for k in (0, 1):
        s = np.convolve(np.nan_to_num(xy[:, k]), kernel, "same")
        out[:, k] = np.where(seen > 0, s / np.maximum(total, 1e-6), np.nan)
    return out


def follow_ball(candidates, times, length, width):
    """Best ball path through noisy candidates.

    candidates[i]: (n, 3) x, y, score, or None. Returns (ball (T, 2), seen (T,))."""
    T = len(times)
    ball, seen = np.full((T, 2), np.nan), np.zeros(T, bool)
    # Something that never moves (a penalty spot, a spare ball) is not the match ball.
    grid = {}
    for i, c in enumerate(candidates):
        for x, y, _ in (c if c is not None else ()):
            grid.setdefault((round(x), round(y)), []).append(i)
    total = max(1, sum(c is not None for c in candidates))
    fixed = {k for k, v in grid.items() if len(v) > max(40, 0.04 * total)}
    # Each candidate extends its best earlier candidate; a new path may start anywhere.
    nodes, frames = [], []
    for i, c in enumerate(candidates):
        for x, y, s in (c if c is not None else ()):
            if (round(x), round(y)) in fixed or not (-4 < x < length + 4 and -4 < y < width + 4):
                continue
            nodes.append((x, y, s))
            frames.append(i)
    if not nodes:
        return ball, seen
    nodes, frames = np.array(nodes), np.array(frames)
    when = np.asarray(times)[frames]
    gain = 0.15 + nodes[:, 2]
    best, prev = gain.copy(), np.full(len(nodes), -1)
    start = 0
    top, top_at = 0.0, -1       # best path that ended before the 3 s window
    pending = 0
    for j in range(len(nodes)):
        while when[j] - when[start] > 3.0:
            start += 1
        while pending < start:
            if best[pending] > top:
                top, top_at = best[pending], pending
            pending += 1
        options = np.arange(start, j)
        options = options[frames[options] < frames[j]]
        value, source = top - 0.6 if top_at >= 0 else 0.0, top_at
        if value < 0:
            value, source = 0.0, -1
        if len(options):
            gap = when[j] - when[options]
            dist = np.hypot(*(nodes[options, :2] - nodes[j, :2]).T)
            speed = np.maximum(dist - 1.0, 0) / gap
            score = best[options] - 0.25 * (gap - gap.min()) - 0.012 * speed
            score[speed > 36] = -1e9
            k = int(score.argmax())
            if score[k] > value:
                value, source = score[k], options[k]
        best[j] = value + gain[j]
        prev[j] = source
    j = int(best.argmax())
    path = []
    while j >= 0:
        path.append(j)
        j = prev[j]
    for j in path:
        ball[frames[j]] = nodes[j, :2]
        seen[frames[j]] = True
    # Fill short gaps in a straight line.
    idx = np.flatnonzero(seen)
    for a, b in zip(idx[:-1], idx[1:]):
        if 1 < b - a and times[b] - times[a] <= 1.6:
            f = ((np.asarray(times[a + 1:b]) - times[a]) / (times[b] - times[a]))[:, None]
            ball[a + 1:b] = ball[a] * (1 - f) + ball[b] * f
    return ball, seen


def build(frames, homographies, options):
    """Turns raw detections into Tracking.

    frames[i]: dict(t, people (n, 5), colours (n, 3), balls (m, 5))
    options: length, width, kit_ours, kit_theirs, direction (+1/-1), second_half (s or None)"""
    L, W = options["length"], options["width"]
    times = np.array([f["t"] for f in frames], float)
    half = options.get("second_half")
    period = np.where(times >= half, 2, 1) if half else np.ones(len(times), int)
    direction = np.where(period == 1, options["direction"], -options["direction"])
    points, colours, balls = [], [], []
    for f, H in zip(frames, homographies):
        if H is None:
            points.append(None), colours.append(None), balls.append(None)
            continue
        p, b = f["people"], f["balls"]
        feet = project(H, np.column_stack((p[:, 0] + p[:, 2] / 2, p[:, 1] + p[:, 3])))
        on = ((feet > (-MARGIN, -MARGIN)) & (feet < (L + MARGIN, W + MARGIN))).all(1)
        points.append(feet[on]), colours.append(f["colours"][on])
        spot = project(H, np.column_stack((b[:, 0] + b[:, 2] / 2, b[:, 1] + b[:, 3])))
        balls.append(np.column_stack((spot, b[:, 4]))[np.isfinite(spot).all(1)])
    tracks = link(points, colours, times, period)
    labels, _ = sort_teams(tracks, options["kit_ours"], options["kit_theirs"])

    where = [np.array(t.points) for t in tracks]
    for i, p in enumerate(where):
        x, y = np.median(p, axis=0)
        if not (0 <= x <= L and -0.5 <= y <= W + 0.5):      # ball boys, substitutes, photographers
            labels[i] = OTHER
        elif np.ptp(p, axis=0).max() < 1.0 and times[tracks[i].frames[-1]] - times[tracks[i].frames[0]] > 6:
            labels[i] = OTHER                               # a goalpost or a corner flag

    # A goalkeeper wears another colour and stays near one goal; each side has one at a time.
    keeper = np.zeros(len(tracks), bool)
    taken = {OURS: [], THEIRS: []}
    for i in sorted(range(len(tracks)), key=lambda i: -len(tracks[i].frames)):
        p, first, last = where[i], tracks[i].frames[0], tracks[i].frames[-1]
        x = float(np.median(p[:, 0]))
        moved = np.ptp(p, axis=0).max() >= 1.0
        if labels[i] != OTHER or not moved or not 0 <= x <= L or min(x, L - x) > 25 or (np.abs(p[:, 1] - W / 2) < 22).mean() < 0.8:
            continue
        side = OURS if (x < L / 2) == (direction[first] > 0) else THEIRS
        if any(first <= b and a <= last for a, b in taken[side]):
            continue
        taken[side].append((first, last))
        labels[i], keeper[i] = side, True
    xy, team, gk, source = [], [], [], []
    for group in join(tracks, [f"{l}{k}" for l, k in zip(labels, keeper)], times, period):
        if labels[group[0]] == OTHER:
            continue
        path = np.full((len(times), 2), np.nan, np.float32)
        for i in group:
            path[tracks[i].frames] = tracks[i].points
        seen = np.flatnonzero(np.isfinite(path[:, 0]))
        for a, b in zip(seen[:-1], seen[1:]):       # fill blinks of under a second
            if 1 < b - a and times[b] - times[a] <= 1.0:
                f = ((times[a + 1:b] - times[a]) / (times[b] - times[a]))[:, None]
                path[a + 1:b] = path[a] * (1 - f) + path[b] * f
        shown = path[np.isfinite(path[:, 0])]
        if len(shown) < 5:
            continue
        xy.append(path), team.append(labels[group[0]]), gk.append(keeper[group[0]]), source.append(group[0])
    ball, seen = follow_ball(balls, times, L, W)
    dt = float(np.median(np.diff(times))) if len(times) > 1 else 0.2
    xy = [smooth_path(p, dt) for p in xy]
    return Tracking(times, np.array(xy, np.float32).reshape(-1, len(times), 2), np.array(team, int),
                    np.array(gk, bool), ball, seen, direction, period, L, W,
                    float(np.mean([h is not None for h in homographies])) if homographies else 0.0, source)
