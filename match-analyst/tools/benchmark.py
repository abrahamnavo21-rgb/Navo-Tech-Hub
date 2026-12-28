"""Measures pass detection against two professional matches with hand-labelled passes.

    python tools/benchmark.py

Downloads about 125 MB of open tracking data from Metrica Sports
(https://github.com/metrica-sports/sample-data) into data/metrica. "Rough" adds
position noise of 35 cm and hides the ball a quarter of the time, as video does."""
import csv
import os
import sys
import urllib.request

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)
from matchlab import passes, tracker  # noqa: E402

BASE = "https://raw.githubusercontent.com/metrica-sports/sample-data/master/data/Sample_Game_{g}/Sample_Game_{g}_{f}.csv"
SIZE = np.array([105.0, 68.0])


def fetch(game, name):
    path = os.path.join(ROOT, "data", "metrica", f"{game}_{name}.csv")
    if not os.path.exists(path):
        os.makedirs(os.path.dirname(path), exist_ok=True)
        urllib.request.urlretrieve(BASE.format(g=game, f=name), path + ".part")
        os.replace(path + ".part", path)
    return path


def load(game, rough):
    sides, names = [], []
    for side in ("Home", "Away"):
        path = fetch(game, f"RawTrackingData_{side}_Team")
        with open(path) as f:
            head = [next(f) for _ in range(3)][2].strip().split(",")
        who = [h for h in head[3:] if h and h != "Ball"]
        data = np.genfromtxt(path, delimiter=",", skip_header=3)[::5]      # 25 -> 5 per second
        sides.append(data[:, 3:3 + 2 * len(who)].reshape(len(data), -1, 2) * SIZE)
        names.append(who)
        ball = data[:, 3 + 2 * len(who):5 + 2 * len(who)] * SIZE
    t, period = data[:, 2], data[:, 0].astype(int)
    xy = np.concatenate(sides, 1).transpose(1, 0, 2)
    seen = np.isfinite(ball[:, 0])
    if rough:
        r = np.random.default_rng(0)
        xy = np.array([tracker.smooth_path(p + r.normal(0, 0.35, p.shape), 0.2) for p in xy])
        hidden, i = np.zeros(len(t), bool), 0
        while i < len(t):
            i += int(r.exponential(15)) + 1
            gap = int(r.exponential(5)) + 1
            hidden[i:i + gap] = True
            i += gap
        spots = [None if not s else np.zeros((0, 3)) if h else np.array([[*(b + r.normal(0, 0.35, 2)), 0.8]]) for s, h, b in zip(seen, hidden, ball)]
        ball, seen = tracker.follow_ball(spots, t, *SIZE)
    team = np.repeat([0, 1], [len(n) for n in names])
    first = 1 if np.nanmean(xy[0][:50, 0]) < SIZE[0] / 2 else -1
    tr = tracker.Tracking(t, xy.astype(np.float32), team, np.zeros(len(team), bool), ball, seen, np.where(period == 1, first, -first), period)
    return tr, names[0] + names[1]


def score(tr, names, game):
    found, used = passes.find_passes(tr), set()
    total = matched = passer = outcome = 0
    with open(fetch(game, "RawEventsData")) as f:
        for e in csv.DictReader(f):
            good = e["Type"] == "PASS"
            if not good and not (e["Type"] == "BALL LOST" and e["Subtype"].startswith("INTERCEPTION")):
                continue
            total += 1
            start, side = float(e["Start Time [s]"]), 0 if e["Team"] == "Home" else 1
            near = [(abs(tr.t[p["start"]] - start) + (names[p["from"]] != e["From"]), i) for i, p in enumerate(found)
                    if i not in used and p["team"] == side and abs(tr.t[p["start"]] - start) < 1.6]
            if near:
                i = min(near)[1]
                used.add(i)
                matched += 1
                passer += names[found[i]["from"]] == e["From"]
                outcome += found[i]["ok"] == good
    print(f"{total:5} real passes: {matched / total:.0%} found, {matched / len(found):.0%} of reported passes real, "
          f"{passer / matched:.0%} right passer, {outcome / matched:.0%} right result")


if __name__ == "__main__":
    for game in (1, 2):
        for rough in (False, True):
            print(f"Match {game}, {'rough' if rough else 'clean'}:", end=" ")
            score(*load(game, rough), game)
