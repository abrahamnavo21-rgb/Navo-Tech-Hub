"""Who has the ball, passes and turnovers, and how far players run.

All coordinates here are turned so the coach's team always attacks towards +x.
"""
import numpy as np
from scipy.signal import savgol_filter

CONTROL = 2.2        # m, ball this close to a player's feet counts as control
MIN_PASS = 5.0       # m, shorter transfers are treated as a duel or a carry
MAX_FLIGHT = 4.0     # s between two touches for it to be one pass


class Match:
    """Per-frame view of a pipeline result."""

    def __init__(self, res):
        self.L, self.W, self.dt = float(res["L"]), float(res["W"]), float(res["dt"])
        self.t = np.asarray(res["t"], float)
        self.valid = np.asarray(res["valid"], bool)
        self.flip = ~np.asarray(res["defends_left"], bool)
        self.view = np.asarray(res["view"], float)
        self.size = (res["info"]["width"], res["info"]["height"])
        self.ball = self._turn(np.asarray(res["ball"], float), self.flip)
        self.ball_seen = np.asarray(res["ball_seen"], bool).copy()
        self._despike()
        n = len(self.t)
        self.tracks, self.frames = {}, [[] for _ in range(n)]
        for k in res["tracks"]:
            idx = np.clip(np.searchsorted(self.t, np.asarray(k["t"]) - 1e-6), 0, n - 1)
            xy = self._smooth(np.asarray(k["t"], float), self._turn(np.asarray(k["xy"], float), self.flip[idx]))
            self.tracks[k["id"]] = dict(id=k["id"], team=k["team"], role=k["role"], idx=idx, t=self.t[idx], xy=xy)
            for i, p in zip(idx, xy):
                self.frames[i].append((k["id"], k["team"], k["role"], p[0], p[1]))

    def _turn(self, xy, flip):
        return np.where(np.asarray(flip)[:, None], [self.L, self.W] - xy, xy)

    def _despike(self):
        """Drop one- or two-frame jumps where the ball leaps away and straight back."""
        b, bad = self.ball, np.zeros(len(self.ball), bool)
        for i in range(1, len(b) - 1):
            for j in (1, 2, 3):
                for k in (1, 2, 3):
                    if j + k > 4 or i - j < 0 or i + k >= len(b):
                        continue
                    a, c = b[i - j], b[i + k]
                    out = min(np.hypot(*(b[i] - a)), np.hypot(*(b[i] - c)))
                    if out > 4.5 and np.hypot(*(a - c)) < 0.6 * out:
                        bad[i] = True
        good = np.flatnonzero(np.isfinite(b[:, 0]) & ~bad)
        b[bad] = np.nan
        self.ball_seen[bad] = False
        for p, q in zip(good[:-1], good[1:]):
            if 1 < q - p <= 4 and bad[p + 1:q].any():
                b[p + 1:q] = b[p] + (b[q] - b[p]) * np.linspace(0, 1, q - p + 1)[1:-1, None]

    def _smooth(self, t, xy):
        """Light smoothing inside each unbroken stretch: removes camera jitter."""
        out, cut = xy.copy(), np.flatnonzero(np.diff(t) > 3 * self.dt) + 1
        win = max(5, int(round(1.4 / self.dt)) | 1)
        for part in np.split(np.arange(len(t)), cut):
            if len(part) >= win:
                out[part] = savgol_filter(xy[part], win, 2, axis=0)
        return out

    def players(self, i, team, outfield=False):
        """-> ids, Nx2 positions"""
        p = [f for f in self.frames[i] if f[1] == team and not (outfield and f[2] == "gk")]
        return [f[0] for f in p], np.array([f[3:5] for f in p], float).reshape(-1, 2)

    def sees(self, i, pts, share=0.9):
        """Was this part of the pitch on camera? Off-pitch points are ignored."""
        pts = np.asarray(pts, float).reshape(-1, 2)
        pts = pts[(pts > 0).all(1) & (pts[:, 0] < self.L) & (pts[:, 1] < self.W)]
        if not len(pts) or not np.isfinite(self.view[i]).all():
            return False
        if self.flip[i]:
            pts = [self.L, self.W] - pts
        q = np.c_[pts, np.ones(len(pts))] @ self.view[i].T
        c = q[:, 2]
        sign = np.sign(np.median(c))
        with np.errstate(all="ignore"):
            uv = q[:, :2] / q[:, 2:3]
        ok = (c * sign > 0) & (uv > 0).all(1) & (uv[:, 0] < self.size[0]) & (uv[:, 1] < self.size[1])
        return ok.mean() >= share

    def sees_round(self, i, p, r):
        a = np.linspace(0, 2 * np.pi, 9)[:-1]
        return self.sees(i, np.asarray(p) + r * np.c_[np.cos(a), np.sin(a)])


def touches(m):
    """Stretches where one player controls the ball."""
    raw = []
    for i in range(len(m.t)):
        b, who = m.ball[i], None
        if np.isfinite(b[0]) and m.frames[i]:
            P = np.array([f[3:5] for f in m.frames[i]], float)
            d = np.hypot(*(P - b).T)
            o = np.argsort(d)
            if d[o[0]] < CONTROL:
                f = m.frames[i][o[0]]
                # two opponents equally close = contested, nobody has it
                rival = len(o) > 1 and d[o[1]] - d[o[0]] < 0.35 and m.frames[i][o[1]][1] != f[1]
                who = None if rival else (f[0], f[1])
        raw.append(who)
    segs = []
    for i, w in enumerate(raw):
        if w is None:
            continue
        if segs and segs[-1]["id"] == w[0] and i - segs[-1]["b"] <= round(0.8 / m.dt):
            segs[-1]["b"] = i
            segs[-1]["n"] += 1
        else:
            segs.append(dict(id=w[0], team=w[1], a=i, b=i, n=1))
    # a single frame near the ball is a touch only if the ball changed course there
    keep = []
    for s in segs:
        if s["n"] >= 2 or _turned(m, s["a"]):
            keep.append(s)
    out = []
    for s in keep:                                 # same spot, new track number = same player
        p = out[-1] if out else None
        if p and p["team"] == s["team"] and s["a"] - p["b"] <= round(1.0 / m.dt) and \
                (p["id"] == s["id"] or np.hypot(*(_at(m, s["id"], s["a"]) - _at(m, p["id"], p["b"]))) < 2.5):
            p["b"], p["id_end"], p["n"] = s["b"], s["id"], p["n"] + s["n"]
        else:
            out.append(dict(s, id_end=s["id"]))
    return out


def _at(m, tid, i):
    k = m.tracks[tid]
    return k["xy"][min(np.searchsorted(k["idx"], i), len(k["idx"]) - 1)]


def _turned(m, i, span=2):
    if i < span or i + span >= len(m.t):
        return False
    if not m.ball_seen[i]:
        return False
    a, b = m.ball[i] - m.ball[i - span], m.ball[i + span] - m.ball[i]
    na, nb = np.hypot(*a), np.hypot(*b)
    if not np.isfinite(na + nb) or max(na, nb) < 2.5:
        return False
    return bool(a @ b < 0.4 * na * nb or nb > 2.5 * na or na > 2.5 * nb)


def _went_out(m, i, j):
    """First frame in i..j where the ball is clearly off the pitch."""
    for k in range(i, j):
        x, y = m.ball[k]
        if np.isfinite(x) and (x < -0.8 or x > m.L + 0.8 or y < -0.8 or y > m.W + 0.8):
            return k
    return None


def events(m, segs):
    """Passes and other losses of the ball, for both teams."""
    out = []
    for n, s in enumerate(segs):
        nxt = segs[n + 1] if n + 1 < len(segs) else None
        limit = nxt["a"] if nxt else min(len(m.t) - 1, s["b"] + int(MAX_FLIGHT / m.dt))
        start = _at(m, s["id_end"], s["b"])
        gone = _went_out(m, s["b"], limit + 1)
        base = dict(t=float(m.t[s["b"]]), team=s["team"], player=s["id_end"], start=start.round(1).tolist())
        if gone is not None and m.t[gone] - m.t[s["b"]] <= MAX_FLIGHT:
            end = m.ball[gone]
            if np.hypot(*(end - start)) >= MIN_PASS:
                out.append(dict(base, kind="pass", ok=False, why="out of play", to=None, t_end=float(m.t[gone]),
                                end=np.clip(end, 0, [m.L, m.W]).round(1).tolist(), sure=_sure(m, s, None, gone)))
            continue
        if nxt is None or m.t[nxt["a"]] - m.t[s["b"]] > MAX_FLIGHT:
            continue
        end = _at(m, nxt["id"], nxt["a"])
        far = np.hypot(*(end - start))
        base.update(end=end.round(1).tolist(), t_end=float(m.t[nxt["a"]]), to=nxt["id"], sure=_sure(m, s, nxt, nxt["a"]))
        if nxt["team"] == s["team"]:
            if far >= MIN_PASS:
                out.append(dict(base, kind="pass", ok=True, why="reached team-mate"))
        elif far >= MIN_PASS:
            out.append(dict(base, kind="pass", ok=False, why="intercepted"))
        else:
            out.append(dict(base, kind="tackled", ok=False, why="lost in a duel"))
    for k, e in enumerate(out):
        e["key"] = f"{e['t']:.1f}-{e['team']}"
    return out


def _sure(m, a, b, j):
    """High when the ball was really seen in flight and both touches were clear."""
    seen = m.ball_seen[a["b"]:j + 1].mean()
    return bool(seen >= 0.5 and a["n"] >= 2 and (b is None or b["n"] >= 2))


def possession(m, segs, hold=3.0):
    """Team in possession at each frame (None when unclear)."""
    team = [None] * len(m.t)
    for n, s in enumerate(segs):
        nxt = segs[n + 1]["a"] if n + 1 < len(segs) else len(m.t)
        for i in range(s["a"], nxt):
            if i > s["b"] and m.t[i] - m.t[s["b"]] > hold:
                break
            team[i] = s["team"]
    return team


def movement(m, ids):
    """Distance and speed for one player (possibly several track pieces)."""
    dist = secs = fast = 0.0
    top, sprints, pts = 0.0, 0, []
    for tid in ids:
        k = m.tracks[tid]
        t, xy = k["t"], k["xy"]
        pts.append(xy)
        dt = np.diff(t)
        step = np.hypot(*np.diff(xy, axis=0).T)
        ok = (dt < 3 * m.dt) & (step / np.maximum(dt, 1e-6) < 10.5)
        step = np.where(ok & (step / np.maximum(dt, 1e-6) > 0.35), step, 0)     # standing still
        dist += step.sum()
        secs += dt[ok].sum()
        n = max(1, int(round(1.0 / m.dt)))
        if len(step) >= n:                       # speeds are 1-second averages
            v = np.convolve(step, np.ones(n), "valid") / np.maximum(np.convolve(dt, np.ones(n), "valid"), 1e-6)
            top = max(top, float(v.max()))
            run = v > 6.5
            sprints += int((np.diff(np.r_[0, run.astype(int)]) == 1).sum())
            fast += step[step / np.maximum(dt, 1e-6) > 5.5].sum()
    pts = np.concatenate(pts)
    return dict(seconds=round(float(secs), 1), distance=round(float(dist), 1), top_kmh=round(top * 3.6, 1),
                sprints=sprints, fast_distance=round(float(fast), 1),
                average=pts.mean(0).round(1).tolist())
