"""A scripted match with known passes and planted weaknesses (no video needed)."""
import numpy as np

SHAPE = np.array([(6, 34), (22, 17), (20, 28), (20, 40), (22, 51), (33, 14), (32, 28), (32, 41), (33, 54), (46, 26), (46, 42)], float)


def match(minutes=12, seed=1, line_gap=False, risky=False, flip_half=False, wide_view=True):
    """Returns (pipeline-style result, list of true passes (t, team, ok))."""
    rng, dt = np.random.default_rng(seed), 0.2
    n = int(minutes * 60 / dt)
    t = np.arange(n) * dt
    pos = np.zeros((n, 22, 2))
    ball = np.zeros((n, 2))
    truth, side, who, i = [], 0, 6, 0
    drift = np.cumsum(rng.normal(0, 0.05, (n, 22, 2)), 0)
    drift = 2.0 * np.tanh(drift / 2.0)

    def place(k, by):
        """Both blocks shift with the ball."""
        s = np.clip((by - 34) * 0.15, -4, 4)
        own = SHAPE + [8, s]
        opp = [105, 68] - (SHAPE + [8, -s])
        if line_gap and side == 1:
            own = own.copy()
            own[2, 1], own[3, 1] = 22 + s, 46 + s      # 24 m hole between centre backs
        pos[k, :11], pos[k, 11:] = own, opp
        pos[k] += drift[k]

    by = 34.0
    while i < n:
        hold, fly = int(rng.integers(5, 10)), int(rng.integers(4, 7))
        me = side * 11 + who
        for k in range(i, min(n, i + hold)):
            place(k, by)
            ball[k] = pos[k, me] + [0.5, 0.2]
            by = ball[k, 1]
        i += hold
        if i + fly + 5 >= n:
            for k in range(min(i, n), n):
                place(k, by)
                ball[k] = pos[k, me] + [0.5, 0.2]
            break
        ok = rng.random() < 0.8
        if risky and side == 0 and who in (2, 3) and rng.random() < 0.6:
            ok = False
        place(i + fly, by)
        a, spots = ball[i - 1].copy(), pos[i + fly]
        crowd = lambda c: np.sort(np.hypot(*(spots - spots[c]).T))[1]
        mates = [c for c in range(side * 11 + 1, side * 11 + 11) if c != me and 9 < np.hypot(*(spots[c] - a)) < 32 and crowd(c) > 4]
        foes = [c for c in range((1 - side) * 11 + 1, (1 - side) * 11 + 11) if 9 < np.hypot(*(spots[c] - a)) < 32 and crowd(c) > 4]
        pool = (mates if ok else foes) or mates or foes
        c = int(rng.choice(pool))
        ok = c // 11 == side
        for k in range(fly):
            place(i + k, by)
            ball[i + k] = a + (spots[c] - a) * (k + 1) / (fly + 1)
        truth.append((t[i - 1], ("own", "opp")[side], ok))
        i += fly
        side, who = c // 11, c % 11
    defends_left = np.ones(n, bool)
    if flip_half:                                    # teams change ends half way through
        h = n // 2
        pos[h:], ball[h:] = [105, 68] - pos[h:], [105, 68] - ball[h:]
        defends_left[h:] = False
    view = np.array([[8, 0, 540], [0, 8, 200], [0, 0, 1.0]]) if wide_view else np.array([[60, 0, -2500], [0, 60, -1500], [0, 0, 1.0]])
    tracks = [dict(id=j + 1, team="own" if j < 11 else "opp", role="gk" if j in (0, 11) else "player",
                   t=t, xy=pos[:, j] + rng.normal(0, 0.15, (n, 2)), box=np.zeros((n, 4))) for j in range(22)]
    res = dict(info=dict(width=1920, height=1080, fps=25, duration=minutes * 60), L=105.0, W=68.0, dt=dt, t=t,
               valid=np.ones(n, bool), ball=ball + rng.normal(0, 0.1, (n, 2)), ball_seen=np.ones(n, bool),
               view=np.repeat(view[None], n, 0), defends_left=defends_left, tracks=tracks, crops={},
               calibration=[dict(t=0, match=1, error_px=1)])
    return res, truth
