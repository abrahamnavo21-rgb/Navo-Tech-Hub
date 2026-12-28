"""Links detections into player tracks, working in metres on the pitch."""
import numpy as np
from scipy.optimize import linear_sum_assignment

MAX_SPEED = 9.5        # m/s, fast sprint
KEEP = 1.4             # s a track survives without being seen
COLOUR_SCALE, COLOUR_CAP = 45.0, 0.6     # how strongly shirt colour separates players
GATE_BASE, GATE_SPEED = 2.0, 1.0
SMOOTH, LIMIT = 0.35, 1.4


class Tracker:
    def __init__(self):
        self.live, self.done, self.next = [], [], 1

    def update(self, t, xy, score, colours, boxes):
        free = list(range(len(xy)))
        for strong in (True, False):          # confident boxes first, weak ones only extend
            dets = [i for i in free if (score[i] >= 0.45) == strong]
            trs = [k for k in self.live if k["t"][-1] < t]
            if dets and trs:
                C = np.full((len(trs), len(dets)), 1e3)
                for a, k in enumerate(trs):
                    dt = t - k["t"][-1]
                    pred = k["p"] + k["v"] * min(dt, 0.6)
                    gate = GATE_BASE + MAX_SPEED * GATE_SPEED * dt
                    for b, i in enumerate(dets):
                        d = np.hypot(*(xy[i] - pred))
                        if d < gate and np.hypot(*(xy[i] - k["p"])) < GATE_BASE + MAX_SPEED * dt:
                            c = d / gate
                            if colours[i] is not None and k["mean"] is not None:
                                c += min(COLOUR_CAP, np.linalg.norm(colours[i] - k["mean"]) / COLOUR_SCALE)
                            C[a, b] = c
                for a, b in zip(*linear_sum_assignment(C)):
                    if C[a, b] < LIMIT:
                        self._add(trs[a], t, xy[dets[b]], score[dets[b]], colours[dets[b]], boxes[dets[b]])
                        free.remove(dets[b])
        for i in free:
            if score[i] >= 0.5:
                k = dict(id=self.next, t=[], x=[], y=[], s=[], box=[], colour=[], v=np.zeros(2), p=xy[i], mean=None)
                self.next += 1
                self._add(k, t, xy[i], score[i], colours[i], boxes[i])
                self.live.append(k)
        gone = [k for k in self.live if t - k["t"][-1] > KEEP]
        self.live = [k for k in self.live if t - k["t"][-1] <= KEEP]
        self.done += gone

    @staticmethod
    def _add(k, t, p, s, c, box):
        if k["t"]:
            dt = t - k["t"][-1]
            v = (p - k["p"]) / dt
            n = np.hypot(*v)
            v *= min(1, MAX_SPEED / (n + 1e-9))
            k["v"] = (1 - SMOOTH) * k["v"] + SMOOTH * v
        k["p"] = p
        k["t"].append(t); k["x"].append(float(p[0])); k["y"].append(float(p[1]))
        k["s"].append(float(s)); k["box"].append([float(b) for b in box])
        if c is not None and s > 0.5:
            k["mean"] = c if k["mean"] is None else 0.9 * k["mean"] + 0.1 * c
            if len(k["colour"]) < 200:
                k["colour"].append(c)

    def finish(self):
        return [k for k in self.done + self.live if len(k["t"]) >= 4]


def stitch(tracks, max_gap=6.0):
    """Join pieces of the same player split by a short disappearance.

    Only joins when one continuation is clearly the best, so two players are
    not fused by accident."""
    tracks = sorted(tracks, key=lambda k: k["t"][0])
    changed = True
    while changed:
        changed = False
        pairs = []
        for a in tracks:
            for b in tracks:
                gap = b["t"][0] - a["t"][-1]
                if a is b or not 0 < gap <= max_gap or a["team"] != b["team"] or a["role"] != b["role"]:
                    continue
                pa, pb = np.array([a["x"][-1], a["y"][-1]]), np.array([b["x"][0], b["y"][0]])
                n = min(len(a["t"]), 5)
                va = np.zeros(2) if n < 2 else np.array([a["x"][-1] - a["x"][-n], a["y"][-1] - a["y"][-n]]) / (a["t"][-1] - a["t"][-n])
                d = np.hypot(*(pb - pa - va * min(gap, 1.0) * 0.7))
                if d < 1.5 + 3.5 * gap:
                    pairs.append((d / (1.5 + 3.5 * gap), a["id"], b["id"]))
        pairs.sort()
        by = {k["id"]: k for k in tracks}
        for c, i, j in pairs:
            rival = [q for q, m, n in pairs if (m == i) != (n == j)]
            if rival and min(rival) < c + 0.2:
                continue
            a, b = by[i], by[j]
            for f in ("t", "x", "y", "s", "box", "colour"):
                a[f] = a[f] + b[f]
            tracks = [k for k in tracks if k["id"] != j]
            changed = True
            break
    return tracks
