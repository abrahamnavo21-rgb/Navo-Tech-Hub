"""Finds repeated defensive weaknesses and tactical mistakes.

Every rule is a plain football rule of thumb with a number behind it, and every
finding points to the moments that triggered it, so the coach can check the
video and disagree. Rules only judge moments when the relevant part of the
pitch was on camera. Change the numbers in LIMITS to suit your level.
"""
import numpy as np

LIMITS = dict(
    line_gap=15.0,        # m between neighbours in the back line
    block_gap=16.0,       # m between defence and midfield
    free_man=4.0,         # m to the nearest defender, inside our box area
    pressure=5.0,         # m from the ball carrier to our nearest player
    support=18.0,         # m, a team-mate within this range is a passing option
    own_end=38.0,         # m from our goal: losing the ball here is dangerous
    react=4.0,            # s allowed to press after losing the ball
)

# key: (group, title, why it matters, good per-10-min rate, bad per-10-min rate)
RULES = {
    "line_gap": ("defence", "Gaps in the back line",
                 "A wide gap between two defenders is where through balls and runs in behind come from.", 2, 6),
    "block_gap": ("defence", "Space between defence and midfield",
                  "Opponents who receive between the lines can turn and run at the defence.", 2, 6),
    "free_man": ("defence", "Opponents left free near our goal",
                 "An unmarked player in the box needs only one touch to score.", 1, 3),
    "no_pressure": ("defence", "No pressure on the ball",
                    "A player with time picks the best pass. Pressure hides the dangerous options.", 3, 8),
    "flank": ("defence", "Attacked down one side",
              "The opponent keeps finding the same route, so that side needs help.", 0, 0),
    "risky_loss": ("mistake", "Losing the ball near our own goal",
                   "The team is spread out to build up, so a loss here often becomes a chance.", 1, 4),
    "isolated": ("mistake", "Ball carrier left without support",
                 "With fewer than two close options the player must dribble or hit a hopeful ball.", 2, 6),
    "slow_react": ("mistake", "Slow reaction after losing the ball",
                   "The first seconds after a loss are the best time to win the ball back.", 1, 4),
    "exposed": ("mistake", "Too few players behind the ball",
                "When the ball is lost, the opponent can counter against an open defence.", 1, 3),
}


def _episodes(m, flags, values, need, gap=0.8):
    """Join flagged frames into moments that last at least `need` seconds."""
    out, cur = [], None
    for i in np.flatnonzero(flags):
        if cur and m.t[i] - m.t[cur[-1]] <= gap:
            cur.append(i)
        else:
            if cur:
                out.append(cur)
            cur = [i]
    if cur:
        out.append(cur)
    res = []
    for c in out:
        if m.t[c[-1]] - m.t[c[0]] + m.dt >= need:
            k = max(c, key=lambda i: values[i])
            res.append(dict(t=float(m.t[c[0]]), t_end=float(m.t[c[-1]]), frame=int(k), value=round(float(values[k]), 1)))
    return res


def analyse(m, team, segs, evs):
    n = len(m.t)
    F = {k: np.zeros(n, bool) for k in ("line_gap", "block_gap", "free_man", "no_pressure", "isolated")}
    V = {k: np.zeros(n) for k in F}
    judged = {k: 0 for k in F}
    marks = {k: {} for k in RULES}
    holder = [None] * n
    for s in segs:
        for i in range(s["a"], s["b"] + 1):
            holder[i] = s["id"] if s["id"] in {f[0] for f in m.frames[i]} else s["id_end"]
    c = m.W / 2

    for i in range(n):
        if not m.valid[i] or not np.isfinite(m.ball[i, 0]) or team[i] is None:
            continue
        ball = m.ball[i]
        ids, own = m.players(i, "own", outfield=True)
        _, own_all = m.players(i, "own")
        oid, opp = m.players(i, "opp", outfield=True)
        if team[i] == "opp":
            order = np.argsort(own[:, 0]) if len(own) else []
            # full defensive shape must be visible: most of the team, back line on camera
            if len(own) >= 7 and ball[0] < 62:
                back = own[order[:4]]
                ys = back[np.argsort(back[:, 1])]
                line_seen = m.sees(i, [(max(1, back[:, 0].mean()), y) for y in np.linspace(12, m.W - 12, 7)])
                if line_seen and np.ptp(back[:, 0]) < 14:
                    judged["line_gap"] += 1
                    g = np.diff(ys[:, 1])
                    # only gaps in the central lane, where a run through would hurt
                    mid = (ys[1:, 1] + ys[:-1, 1]) / 2
                    g = np.where(np.abs(mid - c) < 20, g, 0)
                    if g.max() > LIMITS["line_gap"]:
                        k = int(g.argmax())
                        F["line_gap"][i], V["line_gap"][i] = True, g.max()
                        marks["line_gap"][i] = [ys[k].tolist(), ys[k + 1].tolist()]
                    judged["block_gap"] += 1
                    mids = own[order[4:7]]
                    g = mids[:, 0].mean() - back[:, 0].mean()
                    if g > LIMITS["block_gap"] and ball[0] > back[:, 0].mean():
                        F["block_gap"][i], V["block_gap"][i] = True, g
                        marks["block_gap"][i] = [[float(back[:, 0].mean()), c], [float(mids[:, 0].mean()), c]]
            if ball[0] < 32 and len(opp) and m.sees_round(i, (12, c), 9):
                judged["free_man"] += 1
                box = opp[(opp[:, 0] < 17) & (np.abs(opp[:, 1] - c) < 17)]
                if len(box) and len(own_all):
                    d = np.hypot(*(box[:, None] - own_all[None]).transpose(2, 0, 1)).min(1)
                    away = np.hypot(*(box - ball).T) > 3
                    d = np.where(away, d, 0)
                    if d.max() > LIMITS["free_man"]:
                        F["free_man"][i], V["free_man"][i] = True, d.max()
                        marks["free_man"][i] = [box[d.argmax()].tolist()]
            h = holder[i]
            if h in oid and ball[0] < 58:
                p = opp[oid.index(h)]
                if m.sees_round(i, p, LIMITS["pressure"]):
                    judged["no_pressure"] += 1
                    d = np.hypot(*(own_all - p).T).min() if len(own_all) else 20.0
                    if d > LIMITS["pressure"]:
                        F["no_pressure"][i], V["no_pressure"][i] = True, min(d, 25)
                        marks["no_pressure"][i] = [p.tolist()]
        else:
            h = holder[i]
            if h in ids:
                p = own[ids.index(h)]
                if m.sees_round(i, p, LIMITS["support"] * 0.8):
                    judged["isolated"] += 1
                    near = (np.hypot(*(own_all - p).T) < LIMITS["support"]).sum() - 1
                    rival = np.hypot(*(opp - p).T).min() if len(opp) else 99
                    if near < 2 and rival < 6:
                        F["isolated"][i], V["isolated"][i] = True, 10 - near * 3 - rival / 3
                        marks["isolated"][i] = [p.tolist()]

    moments = {
        "line_gap": _episodes(m, F["line_gap"], V["line_gap"], 1.0),
        "block_gap": _episodes(m, F["block_gap"], V["block_gap"], 1.4),
        "free_man": _episodes(m, F["free_man"], V["free_man"], 0.6),
        "no_pressure": _episodes(m, F["no_pressure"], V["no_pressure"], 1.6),
        "isolated": _episodes(m, F["isolated"], V["isolated"], 1.0),
        "risky_loss": [], "slow_react": [], "exposed": [], "flank": [],
    }
    losses = [e for e in evs if e["team"] == "own" and not e["ok"]]
    for e in losses:
        i = int(np.searchsorted(m.t, e["t"] - 1e-6))
        one = dict(t=e["t"], t_end=e["t_end"], frame=i)
        if e["start"][0] < LIMITS["own_end"] and e["why"] != "out of play":
            moments["risky_loss"].append(dict(one, value=round(LIMITS["own_end"] - e["start"][0], 1)))
            marks["risky_loss"][i] = [e["start"], e["end"]]
        if e["why"] == "out of play":
            continue
        j = int(np.searchsorted(m.t, e["t_end"] - 1e-6))
        if e["end"][0] > 45:                          # lost high up: did anyone jump on it?
            close = steady = False
            k = j
            while k < n and m.t[k] - m.t[j] <= LIMITS["react"] and team[k] == "opp":
                h = holder[k]
                oid, opp = m.players(k, "opp")
                _, own = m.players(k, "own")
                p = opp[oid.index(h)] if h in oid else m.ball[k]
                if not np.isfinite(p).all() or not m.sees_round(k, p, 5):
                    k += 1
                    continue
                steady = True
                close |= bool(len(own) and np.hypot(*(own - p).T).min() < 2.5)
                k += 1
            if steady and not close and k > j and m.t[k - 1] - m.t[j] >= LIMITS["react"] - 1:
                moments["slow_react"].append(dict(one, frame=min(n - 1, j + int(2 / m.dt)), value=1.0))
                marks["slow_react"][min(n - 1, j + int(2 / m.dt))] = [e["end"]]
            _, own = m.players(j, "own", outfield=True)
            x = e["end"][0]
            behind = [(a, b) for a in np.linspace(max(22, x - 40), x, 5) for b in np.linspace(8, m.W - 8, 5)]
            if m.sees(j, behind, 0.85):
                left = int((own[:, 0] < x - 2).sum())
                if left < 4:
                    moments["exposed"].append(dict(one, frame=j, value=float(5 - left)))
                    marks["exposed"][j] = [e["end"]]

    # where opponents enter our defensive third
    entries, last = [], None
    for i in range(1, n):
        a, b = m.ball[i - 1], m.ball[i]
        if team[i] == "opp" and np.isfinite(a[0] + b[0]) and a[0] >= 35 > b[0] >= 0 and (last is None or m.t[i] - last > 5):
            entries.append((i, "left" if b[1] < m.W / 3 else "right" if b[1] > 2 * m.W / 3 else "centre"))
            last = m.t[i]
    # our team attacks +x, so its own left side has small y
    share = {s: sum(e[1] == s for e in entries) for s in ("left", "centre", "right")}
    for s in ("left", "right"):
        if len(entries) >= 5 and share[s] / len(entries) > 0.5:
            for i, side in entries:
                if side == s:
                    moments["flank"].append(dict(t=float(m.t[i]), t_end=float(m.t[i]), frame=i, value=1.0, side=s))
                    marks["flank"][i] = [m.ball[i].tolist()]
    watched = m.valid.sum() * m.dt
    return _findings(m, moments, marks, watched, share), dict(entries=share, judged={k: round(v * m.dt) for k, v in judged.items()})


def _findings(m, moments, marks, watched, share):
    out = []
    mins = max(watched / 60, 0.1)
    for key, eps in moments.items():
        if not eps:
            continue
        group, title, why, good, bad = RULES[key]
        rate = len(eps) / mins * 10
        if key == "flank":
            level = "medium" if len(eps) < 8 else "high"
            title = f"Attacked down our {eps[0]['side']} side"
        elif mins >= 10:
            if rate < good:
                continue
            level = "high" if rate >= bad else "medium"
        else:
            level = "early sign"             # too little football to call it a pattern
        best = sorted(eps, key=lambda e: -e["value"])[:5]
        for e in best:
            i = e["frame"]
            e["snapshot"] = dict(
                own=[[round(f[3], 1), round(f[4], 1)] for f in m.frames[i] if f[1] == "own"],
                opp=[[round(f[3], 1), round(f[4], 1)] for f in m.frames[i] if f[1] == "opp"],
                ball=m.ball[i].round(1).tolist() if np.isfinite(m.ball[i, 0]) else None,
                mark=[[round(float(v), 1) for v in p] for p in marks[key].get(i, [])])
        out.append(dict(key=key, group=group, title=title, why=why, level=level, count=len(eps),
                        saw=_saw(key, eps, share), moments=sorted(best, key=lambda e: e["t"])))
    rank = {"high": 0, "medium": 1, "early sign": 2}
    return sorted(out, key=lambda f: (rank[f["level"]], -f["count"]))


def _saw(key, eps, share):
    n, top = len(eps), max(e["value"] for e in eps)
    times = "once" if n == 1 else f"{n} times"
    total = sum(share.values())
    return {
        "line_gap": f"Seen {times}. The widest gap between two defenders was {top:.0f} m.",
        "block_gap": f"Seen {times}. The distance from defence to midfield reached {top:.0f} m.",
        "free_man": f"Seen {times}. The nearest defender was up to {top:.0f} m away.",
        "no_pressure": f"Seen {times}. Nobody was within {LIMITS['pressure']:.0f} m of the ball carrier for over 1.5 seconds.",
        "flank": f"{n} of {total} entries into our defensive third came down this side.",
        "risky_loss": f"Seen {times}, within {LIMITS['own_end']:.0f} m of our own goal.",
        "isolated": f"Seen {times}. The player on the ball was pressed with fewer than two team-mates within {LIMITS['support']:.0f} m.",
        "slow_react": f"Seen {times}. Nobody got close to the new ball carrier within about {LIMITS['react']:.0f} seconds.",
        "exposed": f"Seen {times}. Fewer than four outfield players were behind the ball when it was lost.",
    }[key]
