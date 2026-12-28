"""Decides which team each tracked player belongs to, from shirt colour.

The coach clicks at least one player from each team, so colours are never
guessed blindly. Anyone matching neither team (referee, staff) becomes "other".
"""
import cv2
import numpy as np

ROLES = ("own", "opp", "own_gk", "opp_gk", "ref")
WEIGHT = np.array([0.45, 1, 1, 0.25, 0.5, 0.5])     # shirt L,a,b then shorts L,a,b


def colour(frame, box):
    """Shirt and shorts colour of one player (weighted Lab), or None if tiny."""
    x1, y1, x2, y2 = box[:4]
    w, h = x2 - x1, y2 - y1
    if h < 14 or w < 5:
        return None
    H, W = frame.shape[:2]

    def patch(xa, xb, ya, yb):
        p = frame[int(max(0, ya)):int(min(H, yb)) + 1, int(max(0, xa)):int(min(W, xb)) + 1]
        return cv2.cvtColor(p.astype(np.float32) / 255, cv2.COLOR_BGR2Lab).reshape(-1, 3) if p.size else None

    # the ground right beside this player, so pitch pixels can be ignored
    sides = [patch(x1 - 0.45 * w, x1 - 0.1 * w, y1 + 0.3 * h, y2), patch(x2 + 0.1 * w, x2 + 0.45 * w, y1 + 0.3 * h, y2)]
    sides = [p for p in sides if p is not None and len(p) > 4]
    ground = np.median(np.concatenate(sides), 0) if sides else None
    out = []
    for lo, hi in ((0.16, 0.46), (0.5, 0.64)):
        lab = patch(x1 + 0.22 * w, x1 + 0.78 * w, y1 + lo * h, y1 + hi * h)
        if lab is None:
            return None
        if ground is not None:
            far = np.linalg.norm((lab - ground) * [0.5, 1, 1], axis=1)
            body = far > max(9, 0.45 * np.percentile(far, 90))
            if body.sum() >= max(6, 0.12 * len(lab)):
                lab = lab[body]
        out.append(np.median(lab, 0))
    return np.concatenate(out) * WEIGHT


def assign(tracks, refs, L):
    """Set track['team'] ('own'|'opp'|None) and track['role'].

    refs: role -> list of colour vectors from the coach's clicks."""
    cent = {r: np.median(v, 0) for r, v in refs.items() if len(v)}
    if "own" not in cent or "opp" not in cent:
        raise ValueError("Mark at least one of your players and one opponent.")
    feats = {tr["id"]: np.median(tr["colour"], 0) for tr in tracks if len(tr["colour"])}
    size = {tr["id"]: len(tr["t"]) for tr in tracks}
    gap = np.linalg.norm(cent["own"] - cent["opp"])
    limit = max(14.0, min(30.0, 0.62 * gap))

    def label(f):
        d = {r: np.linalg.norm(f - c) for r, c in cent.items()}
        r = min(d, key=d.get)
        return r if d[r] < limit else "other"

    for _ in range(4):                       # let the colours settle on the whole match
        lab = {i: label(f) for i, f in feats.items()}
        for r in ("own", "opp"):
            m = [i for i in feats if lab[i] == r]
            if m:
                w = np.array([size[i] for i in m], float)
                mean = (np.array([feats[i] for i in m]) * w[:, None]).sum(0) / w.sum()
                cent[r] = 0.5 * np.median(refs[r], 0) + 0.5 * mean
    for tr in tracks:
        r = lab.get(tr["id"], "other")
        tr["role"] = {"own_gk": "gk", "opp_gk": "gk", "own": "player", "opp": "player"}.get(r, "other")
        tr["team"] = r[:3] if r[:3] in ("own", "opp") else None
    return cent


def rescue_keepers(tracks, side_of, L, W):
    """A lone odd-coloured player living in a penalty area is that end's keeper.

    side_of(t) -> True when the coach's team defends the left goal at time t."""
    for tr in tracks:
        if tr["role"] != "other" or len(tr["t"]) < 10:
            continue
        x, y = np.array(tr["x"]), np.array(tr["y"])
        inside = np.abs(y - W / 2) < 18
        for left, m in ((True, (x < 18) & (x > -1.5) & inside), (False, (x > L - 18) & (x < L + 1.5) & inside)):
            # beside the goal line there are photographers and ball kids: need on-pitch
            if m.mean() > 0.8 and np.median(np.minimum(x, L - x)) > 0.5:
                own = side_of(tr["t"][0]) == left
                tr["role"], tr["team"] = "gk", "own" if own else "opp"
