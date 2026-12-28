"""Pitch geometry in metres.

x runs along the length (0 = left goal line as seen on screen), y runs across
the width (0 = the touchline FURTHEST from the camera).
"""
import numpy as np

BOX_DEPTH, BOX_WIDTH = 16.5, 40.32
SIX_DEPTH, SIX_WIDTH = 5.5, 18.32
CIRCLE_R, SPOT = 9.15, 11.0


def landmarks(L=105.0, W=68.0):
    """Points a coach can recognise and click. key -> (label, x, y)"""
    c = W / 2
    bt, bb = c - BOX_WIDTH / 2, c + BOX_WIDTH / 2
    st, sb = c - SIX_WIDTH / 2, c + SIX_WIDTH / 2
    arc = (CIRCLE_R ** 2 - (BOX_DEPTH - SPOT) ** 2) ** 0.5
    pts = {
        "corner_far_left": ("Corner flag: far left", 0, 0),
        "corner_near_left": ("Corner flag: near left", 0, W),
        "corner_far_right": ("Corner flag: far right", L, 0),
        "corner_near_right": ("Corner flag: near right", L, W),
        "half_far": ("Halfway line meets far touchline", L / 2, 0),
        "half_near": ("Halfway line meets near touchline", L / 2, W),
        "centre": ("Centre spot", L / 2, c),
        "circle_far": ("Centre circle meets halfway line, far side", L / 2, c - CIRCLE_R),
        "circle_near": ("Centre circle meets halfway line, near side", L / 2, c + CIRCLE_R),
        "circle_left": ("Centre circle, left-most point", L / 2 - CIRCLE_R, c),
        "circle_right": ("Centre circle, right-most point", L / 2 + CIRCLE_R, c),
    }
    for side, sx in (("left", lambda d: d), ("right", lambda d: L - d)):
        pts.update({
            f"box_{side}_far": (f"{side.title()} penalty area: far corner", sx(BOX_DEPTH), bt),
            f"box_{side}_near": (f"{side.title()} penalty area: near corner", sx(BOX_DEPTH), bb),
            f"box_{side}_goal_far": (f"{side.title()} penalty area meets goal line, far", sx(0), bt),
            f"box_{side}_goal_near": (f"{side.title()} penalty area meets goal line, near", sx(0), bb),
            f"six_{side}_far": (f"{side.title()} six-yard box: far corner", sx(SIX_DEPTH), st),
            f"six_{side}_near": (f"{side.title()} six-yard box: near corner", sx(SIX_DEPTH), sb),
            f"six_{side}_goal_far": (f"{side.title()} six-yard box meets goal line, far", sx(0), st),
            f"six_{side}_goal_near": (f"{side.title()} six-yard box meets goal line, near", sx(0), sb),
            f"spot_{side}": (f"{side.title()} penalty spot", sx(SPOT), c),
            f"arc_{side}_far": (f"{side.title()} D meets penalty area, far", sx(BOX_DEPTH), c - arc),
            f"arc_{side}_near": (f"{side.title()} D meets penalty area, near", sx(BOX_DEPTH), c + arc),
        })
    return pts


def lines(L=105.0, W=68.0):
    """Every painted line as polylines (used to draw and to align the camera)."""
    c = W / 2
    bt, bb = c - BOX_WIDTH / 2, c + BOX_WIDTH / 2
    st, sb = c - SIX_WIDTH / 2, c + SIX_WIDTH / 2
    a = np.linspace(0, 2 * np.pi, 49)
    out = [
        [(0, 0), (L, 0), (L, W), (0, W), (0, 0)],
        [(L / 2, 0), (L / 2, W)],
        [(L / 2 + CIRCLE_R * np.cos(t), c + CIRCLE_R * np.sin(t)) for t in a],
    ]
    lim = np.arccos((BOX_DEPTH - SPOT) / CIRCLE_R)
    d = np.linspace(-lim, lim, 15)
    for sx in (lambda v: v, lambda v: L - v):
        out += [
            [(sx(0), bt), (sx(BOX_DEPTH), bt), (sx(BOX_DEPTH), bb), (sx(0), bb)],
            [(sx(0), st), (sx(SIX_DEPTH), st), (sx(SIX_DEPTH), sb), (sx(0), sb)],
            [(sx(SPOT + CIRCLE_R * np.cos(t)), c + CIRCLE_R * np.sin(t)) for t in d],
        ]
    return [np.array(p, float) for p in out]


def line_samples(L=105.0, W=68.0, step=0.5):
    pts = []
    for poly in lines(L, W):
        for a, b in zip(poly[:-1], poly[1:]):
            n = max(1, int(np.hypot(*(b - a)) / step))
            pts.append(a + (b - a) * np.linspace(0, 1, n, endpoint=False)[:, None])
    return np.concatenate(pts)


def project(H, pts):
    """Apply a 3x3 homography to Nx2 points. Points behind the camera -> nan."""
    pts = np.asarray(pts, float).reshape(-1, 2)
    q = np.c_[pts, np.ones(len(pts))] @ H.T
    w = q[:, 2:3].copy()
    w[np.abs(w) < 1e-9] = np.nan
    return q[:, :2] / w
