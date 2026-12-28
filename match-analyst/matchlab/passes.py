"""Works out who has the ball, and from that the passes of both teams."""
import numpy as np

from .pitch import GOAL_WIDTH

REACH = 2.0         # metres from the ball at which a player can be playing it
MIN_LENGTH = 4.0    # shorter exchanges are treated as a tackle or a shared touch
MAX_FLIGHT = 6.0    # seconds
TURN = 8.0          # change in ball velocity (m/s) that shows it was played
TURN_1 = 9.0        # the same, for a player near the ball in a single frame


def touches(tr):
    """Spells on the ball: list of (player, first frame, last frame)."""
    T = len(tr.t)
    if not len(tr.team):
        return []
    dist = np.linalg.norm(tr.xy - tr.ball[None].astype(np.float32), axis=2)
    dist[~np.isfinite(dist)] = 99.0
    near, gap = dist.argmin(0), dist.min(0)
    # Ball speed and turn between the frames before and after.
    step = np.full((T, 2), np.nan)
    step[1:] = np.diff(tr.ball, axis=0) / np.maximum(np.diff(tr.t), 1e-3)[:, None]
    speed = np.linalg.norm(step, axis=1)
    spells = []
    owner = -1
    for i in range(T):
        who = int(near[i])
        d = gap[i]
        if d > REACH:
            continue
        # Stay with the current owner in a close duel.
        if owner >= 0 and spells and i - spells[-1][2] <= 2 and dist[owner, i] < min(REACH, d + 0.7):
            who = owner
        after = step[i + 1] if i + 1 < T else np.array([np.nan, np.nan])
        turned = False
        if np.isfinite(step[i]).all() and np.isfinite(after).all():
            turned = np.linalg.norm(after - step[i]) > TURN
        slow = np.nanmin([speed[i], speed[i + 1] if i + 1 < T else np.inf, np.inf]) < 7.0
        # Between sightings the ball is only assumed to travel straight.
        if not tr.ball_seen[i] and speed[i] > 3.0:
            continue
        # A ball flying past a player is not a touch.
        if not (slow or turned):
            continue
        if spells and spells[-1][0] == who and tr.t[i] - tr.t[spells[-1][2]] < 1.5:
            spells[-1][2] = i
        else:
            spells.append([who, i, i])
        owner = who
    # One frame near a slow ball in a crowd says little, unless the ball's path changed there.
    kept = []
    for who, a, b in spells:
        if b == a:
            before = step[a]
            after = step[a + 1] if a + 1 < T else np.array([np.nan, np.nan])
            change = np.linalg.norm(after - before) if np.isfinite(before).all() and np.isfinite(after).all() else 0
            if change < TURN_1 or not tr.ball_seen[a]:
                continue
        if kept and kept[-1][0] == who and tr.t[a] - tr.t[kept[-1][2]] < 2.0:
            kept[-1][2] = b
        else:
            kept.append([who, a, b])
    return [tuple(s) for s in kept]


def find_passes(tr, spells=None):
    """All passes: dicts with frames, players, positions, length and outcome."""
    spells = touches(tr) if spells is None else spells
    L, W = tr.length, tr.width
    out = []
    for (a, a0, a1), (b, b0, _) in zip(spells[:-1], spells[1:]):
        flight = tr.t[b0] - tr.t[a1]
        if a == b or flight > MAX_FLIGHT or tr.period[a1] != tr.period[b0]:
            continue
        start, end = tr.ball[a1], tr.ball[b0]
        length = float(np.linalg.norm(end - start))
        if length < MIN_LENGTH:
            continue
        way = tr.direction[a1] * (1 if tr.team[a] == 0 else -1)
        ahead = (L - start[0]) if way > 0 else start[0]
        path = tr.ball[a1:b0 + 1]
        goal_x = L if way > 0 else 0
        reached = np.abs(path[:, 0] - goal_x) < 3
        on_goal = reached & (np.abs(path[:, 1] - W / 2) < GOAL_WIDTH / 2 + 2)
        speed = length / max(flight, 1e-3)
        if ahead < 30 and tr.team[a] != tr.team[b] and speed > 11 and on_goal.any():
            continue        # a shot, not a pass
        outside = (path[:, 0] < -0.7) | (path[:, 0] > L + 0.7) | (path[:, 1] < -0.7) | (path[:, 1] > W + 0.7)
        went_out = outside.sum() >= 2
        out.append({
            "start": int(a1), "end": int(b0), "from": int(a), "to": int(b), "team": int(tr.team[a]),
            "ok": bool(tr.team[a] == tr.team[b] and not went_out), "out": bool(went_out),
            "x0": float(start[0]), "y0": float(start[1]), "x1": float(end[0]), "y1": float(end[1]),
            "length": length, "gain": float((end[0] - start[0]) * way),
        })
    return out


def possession(tr, spells):
    """Team on the ball per frame (-1 when unclear)."""
    who = np.full(len(tr.t), -1)
    for i, (p, a, b) in enumerate(spells):
        end = b + 1
        if i + 1 < len(spells) and tr.t[spells[i + 1][1]] - tr.t[b] <= MAX_FLIGHT \
                and tr.period[spells[i + 1][1]] == tr.period[b]:
            end = spells[i + 1][1]
        who[a:end] = tr.team[p]
    return who
