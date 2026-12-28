"""An invented match, as tracking data. Used for the sample report and the tests.
Our team is given clear faults: a deep left back, a weak left side and a stretched block."""
import numpy as np

from .tracker import OURS, THEIRS, Tracking

BASE = np.array([(6, 34), (24, 10), (20, 26), (20, 42), (24, 58), (44, 10), (40, 27), (40, 41), (44, 58), (60, 27), (60, 41)], float)
NUMBERS = (1, 3, 5, 4, 2, 11, 8, 6, 7, 9, 10)


def sample(minutes=12, hz=5, seed=7):
    """Returns (Tracking, true passes as (time, passer, receiver, ok), numbers per player)."""
    rng = np.random.default_rng(seed)
    L, W = 105.0, 68.0
    T = int(minutes * 60 * hz)
    t = np.arange(T) / hz
    team = np.r_[np.zeros(11, int), np.ones(11, int)]
    pos = np.concatenate((BASE, np.column_stack((L - BASE[:, 0], W - BASE[:, 1]))))
    xy, ball = np.zeros((22, T, 2)), np.zeros((T, 2))
    wander = np.zeros((22, 2))
    owner, hold, flight = 9, 6, None
    b = pos[owner].copy()
    truth = []
    for i in range(T):
        side = team[owner]
        wander = 0.97 * wander + rng.normal(0, 0.16, (22, 2))
        shift = (b[0] - L / 2) * 0.5
        target = np.concatenate((BASE, np.column_stack((L - BASE[:, 0], W - BASE[:, 1])))) + wander
        target[1:11, 0] += shift + (4 if side == OURS else -2)
        target[12:, 0] += shift + (4 if side == OURS else -4)
        target[:, 1] += (b[1] - W / 2) * 0.35
        if side == THEIRS:
            target[1, 0] -= 7               # our left back drops too deep
            target[[9, 10], 0] += 5         # our forwards do not come back
        for k in range(22):                 # the nearest opponent presses
            if team[k] != side and k not in (0, 11):
                d = np.linalg.norm(pos[k] - b)
                if d < 11 and d == min(np.linalg.norm(pos[j] - b) for j in range(22) if team[j] == team[k]):
                    target[k] = b + (pos[k] - b) / max(d, 0.1) * 2.6
        if flight is None:
            target[owner] = pos[owner] + ((3.0 if side == OURS else -3.0), 0)
        else:
            target[flight[1]] = flight[2]
        move = target - pos
        far = np.linalg.norm(move, axis=1, keepdims=True)
        pos = pos + move / np.maximum(far, 1e-6) * np.minimum(far * 0.16, 7.0 / hz)
        pos = np.clip(pos, (0.5, 0.5), (L - 0.5, W - 0.5))
        if flight is None:
            b = pos[owner] + ((0.4 if side == OURS else -0.4), 0)
            hold -= 1
            if hold <= 0:
                mates = [k for k in range(22) if team[k] == side and k != owner]
                way = 1 if side == OURS else -1
                gap = np.array([np.linalg.norm(pos[k] - pos[owner]) for k in mates])
                gain = np.array([(pos[k][0] - pos[owner][0]) * way for k in mates])
                like = np.exp(-((gap - 15) / 9) ** 2) * np.where(gap < 7, 0.05, 1) * np.exp(gain / 30)
                if side == THEIRS:          # they like attacking our left
                    like *= np.array([2.2 if pos[k][1] < 26 else 1 for k in mates])
                to = int(rng.choice(mates, p=like / like.sum()))
                fail = (0.25 if side == OURS else 0.12) + max(0, np.linalg.norm(pos[to] - pos[owner]) - 20) * 0.012
                ok = rng.random() > fail
                if not ok:
                    foes = [k for k in range(22) if team[k] != side and np.linalg.norm(pos[k] - pos[owner]) > 7]
                    to = min(foes, key=lambda k: np.linalg.norm(pos[k] - pos[to]))
                end = pos[to].copy()
                n = max(3, int(np.linalg.norm(end - b) / 14 * hz))
                truth.append((t[i], owner, to, ok))
                flight = [n, to, end, b.copy(), n]
        else:
            flight[0] -= 1
            b = flight[3] + (flight[2] - flight[3]) * (1 - flight[0] / flight[4])
            if flight[0] == 0:
                owner, hold, flight = flight[1], int(rng.integers(5, 13)), None
        xy[:, i], ball[i] = pos, b
    xy += rng.normal(0, 0.05, xy.shape)
    keeper = np.zeros(22, bool)
    keeper[[0, 11]] = True
    ones = np.ones(T, int)
    tr = Tracking(t, xy.astype(np.float32), team, keeper, ball, np.ones(T, bool), ones, ones, L, W, 1.0, list(range(22)))
    return tr, truth, NUMBERS + NUMBERS
