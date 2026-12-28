"""Finds the most believable ball path through noisy detections."""
import numpy as np
from scipy.spatial import cKDTree

MAX_BALL_SPEED = 38.0


class BallFocus:
    """Remembers roughly where the ball is, so the detector can zoom in there."""

    def __init__(self, L, W):
        self.L, self.W, self.p, self.t = L, W, None, -99.0
        self.v, self.turn = np.zeros(2), 0

    def target(self, t, size, to_image):
        """Pixel to look at next. Sweeps the view when the ball is lost."""
        w, h = size
        if self.p is not None and t - self.t < 1.2:
            q = to_image(self.p + self.v * min(0.4, t - self.t))
            if np.isfinite(q).all() and 0 < q[0] < w and 0 < q[1] < h:
                return q
        self.turn += 1
        return w * (0.5, 0.32, 0.68, 0.18, 0.82)[self.turn % 5], h * (0.45, 0.55)[self.turn % 2]

    def update(self, t, cands):
        best, val = None, 0.18
        for x, y, s in cands:
            if not (-1.5 < x < self.L + 1.5 and -1.5 < y < self.W + 1.5):
                continue
            if self.p is not None:
                d, dt = np.hypot(x - self.p[0], y - self.p[1]), t - self.t
                s = s + 0.25 if d < 2 + 25 * dt else s - max(0, 0.5 - 0.2 * dt)
            if s > val:
                best, val = np.array([x, y]), s
        if best is not None:
            dt = t - self.t
            self.v = np.clip((best - self.p) / dt, -25, 25) if self.p is not None and dt < 0.7 else np.zeros(2)
            self.p, self.t = best, t


def _clutter(frames, L, W):
    """Lower the score of things that sit still for long: spare balls, marks."""
    pts = [(i, x, y) for i, (_, c) in enumerate(frames) for x, y, _ in np.asarray(c, float).reshape(-1, 3)]
    if not pts:
        return lambda i, x, y: 1.0
    A = np.array(pts)
    tree = cKDTree(A[:, 1:])
    ts = np.array([f[0] for f in frames])

    def weight(i, x, y):
        out = max(0.0, -x, x - L, -y, y - W)
        near = A[tree.query_ball_point([x, y], 0.8), 0].astype(int)
        dt = np.abs(ts[near] - ts[i])
        still = len(np.unique(near[(dt < 12)])) * (ts[1] - ts[0] if len(ts) > 1 else 0.2)
        if out > 0.7:
            return 0.15 if still > 1.0 else 0.6
        return 0.5 if still > 7 else 1.0
    return weight


def ball_path(frames, L, W, dt, max_gap=1.6, cost=0.12, proof=0.24):
    """frames: list of (t, Nx3 array x,y,score in pitch metres).

    Returns arrays t, x, y, seen (False where filled in between sightings)."""
    span = int(round(max_gap / dt))
    spots = np.array([[11, W / 2], [L - 11, W / 2]])
    cands, weight = [], _clutter(frames, L, W)
    for i, (t, c) in enumerate(frames):
        keep = []
        for x, y, s in np.asarray(c, float).reshape(-1, 3):
            if not (-4 < x < L + 4 and -4 < y < W + 4):
                continue
            if np.hypot(*(spots - [x, y]).T).min() < 0.7:
                s *= 0.35                                 # painted penalty spot looks like a ball
            keep.append((x, y, s * weight(i, x, y)))
        cands.append(keep)
    best, back = [], []
    for i, cs in enumerate(cands):
        bi, ki = [], []
        for x, y, s in cs:
            gain, frm = 0.0, None
            for g in range(1, span + 1):
                if i - g < 0:
                    break
                for j, (px, py, _) in enumerate(cands[i - g]):
                    d = np.hypot(x - px, y - py)
                    if d > 1.5 + MAX_BALL_SPEED * g * dt:
                        continue
                    v = best[i - g][j] - 0.05 * (g - 1) - 0.02 * d / g
                    if v > gain:
                        gain, frm = v, (i - g, j)
            bi.append(gain + s - cost)
            ki.append(frm)
        best.append(bi)
        back.append(ki)
    # take the strongest chains until the match is covered
    order = sorted(((v, i, j) for i, b in enumerate(best) for j, v in enumerate(b)), reverse=True)
    used = np.zeros(len(frames), bool)
    pos = np.full((len(frames), 2), np.nan)
    trust = np.zeros(len(frames))
    for v, i, j in order:
        if v < 0.5:
            break
        if used[i]:
            continue
        node, chain = (i, j), []
        while node is not None and not used[node[0]]:
            chain.append(node)
            node = back[node[0]][node[1]]
        if len(chain) < 3:
            continue
        for a, b in chain:
            pos[a] = cands[a][b][:2]
            trust[a] = cands[a][b][2]
        used[min(c[0] for c in chain):max(c[0] for c in chain) + 1] = True
    t = np.array([f[0] for f in frames])
    # Better to say "unknown" than to follow a boot or a scrap of paper: drop
    # stretches where the detector was never convinced for about a second.
    r = max(1, int(round(0.8 / dt)))
    support = np.convolve(trust, np.ones(2 * r + 1), "same") / (2 * r + 1)
    pos[(support < proof) & (trust < 0.6)] = np.nan
    seen = np.isfinite(pos[:, 0])
    idx = np.flatnonzero(seen)
    for a, b in zip(idx[:-1], idx[1:]):
        if 1 < b - a <= span and t[b] - t[a] <= max_gap + dt:
            w = np.linspace(0, 1, b - a + 1)[1:-1, None]
            pos[a + 1:b] = pos[a] * (1 - w) + pos[b] * w
    return t, pos[:, 0], pos[:, 1], seen
