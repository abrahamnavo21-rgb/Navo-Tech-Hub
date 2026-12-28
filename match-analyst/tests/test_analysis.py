"""Passes, shape, mistakes, training and the PDF, on tracking data with known answers."""
import dataclasses

import numpy as np

from matchlab import analysis, drills, passes, pipeline, report, sim
from matchlab.tracker import Tracking


def scene(players, ball, team, hz=5, keeper=None):
    """Tracking from functions of time (seconds)."""
    n = len(ball)
    t = np.arange(n) / hz
    xy = np.array([[p(s) if callable(p) else p for s in t] for p in players], np.float32)
    ones = np.ones(n, int)
    return Tracking(t, xy, np.array(team), np.array(keeper if keeper else [False] * len(team)), np.array(ball, float), np.ones(n, bool), ones, ones, source=list(range(len(team))))


def roll(*legs):
    """Ball path: (x, y, seconds) stops joined by straight lines."""
    out = []
    for (x0, y0, rest, go), (x1, y1, *_) in zip(legs[:-1], legs[1:]):
        out += [(x0, y0)] * int(rest * 5)
        out += [(x0 + (x1 - x0) * i / (go * 5), y0 + (y1 - y0) * i / (go * 5)) for i in range(1, int(go * 5))]
    return out + [legs[-1][:2]] * int(legs[-1][2] * 5)


def test_good_and_bad_passes():
    tr = scene([(20, 30), (40, 30), (60, 45)], roll((20, 30, 1, 1), (40, 30, 1, 1.4), (60, 45, 2, 0)), [0, 0, 1])
    found = passes.find_passes(tr)
    assert [(p["from"], p["to"], p["ok"]) for p in found] == [(0, 1, True), (1, 2, False)]
    assert found[0]["length"] == 20 and found[0]["gain"] == 20


def test_ball_rolling_past_a_player_is_not_a_touch():
    tr = scene([(20, 30), (35, 31), (50, 30)], roll((20, 30, 1, 2), (50, 30, 2, 0)), [0, 1, 0])
    assert [(p["from"], p["to"], p["ok"]) for p in passes.find_passes(tr)] == [(0, 2, True)]


def test_nearly_all_simulated_passes_are_found():
    tr, truth, _ = sim.sample(minutes=6)
    found = passes.find_passes(tr)
    hit = sum(any(p["from"] == a and p["to"] == b and p["ok"] == ok and abs(tr.t[p["start"]] - t) < 1.2 for p in found) for t, a, b, ok in truth)
    assert hit / len(truth) > 0.95
    assert hit / len(found) > 0.95


def test_distance_and_speed():
    tr = scene([lambda s: (10 + 5 * s, 20)], [(0, 0)] * 51, [0])
    p = analysis.movement(tr, tr.xy)[0]
    assert abs(p["distance"] - 50) <= 1
    assert abs(p["top_speed"] - 18) < 0.2
    assert p["sprints"] == 0


def test_impossible_speed_is_ignored():
    tr = scene([lambda s: (10, 20) if s < 5 else (80, 20)], [(0, 0)] * 51, [0])
    p = analysis.movement(tr, tr.xy)[0]
    assert p["distance"] == 0


def test_result_does_not_depend_on_which_way_we_attack():
    tr, _, _ = sim.sample(minutes=5)
    size = np.array([105, 68])
    turned = dataclasses.replace(tr, xy=(size - tr.xy).astype(np.float32), ball=size - tr.ball, direction=-tr.direction)
    a = analysis.analyse(*pipeline.apply_names(tr, {}))
    b = analysis.analyse(*pipeline.apply_names(turned, {}))
    assert a["entries"] == b["entries"]
    assert a["pass_summary"] == b["pass_summary"]
    assert [c["state"] for c in a["checks"]] == [c["state"] for c in b["checks"]]
    for p, q in zip(a["passes"], b["passes"]):
        assert abs(p["ax0"] - q["ax0"]) < 0.02 and abs(p["ay1"] - q["ay1"]) < 0.02


def test_planted_faults_are_reported():
    tr, _, _ = sim.sample()
    r = analysis.analyse(*pipeline.apply_names(tr, {}))
    ids = {w["id"] for w in r["weaknesses"]}
    assert {"block_length", "line"} <= ids
    trained = {d["id"] for s in r["training"] for d in s["drills"]}
    assert {"compact_block", "line_together"} <= trained


def team_shape(back_offset=0):
    base = [(6, 34)] + [(22 - (back_offset if k == 0 else 0), 14 + 13 * k) for k in range(4)] + [(33, 14 + 13 * k) for k in range(4)] + [(44, 28), (44, 40)]
    foes = [(100, 34), (18, 20)] + [(50 + 2 * k, 10 + 6 * k) for k in range(9)]
    return base + foes


def test_broken_line_is_a_mistake_and_a_level_line_is_not():
    keeper = [k in (0, 11) for k in range(22)]
    ball = [(52.3, 16.0)] * 40
    broken = scene(team_shape(10), ball, [0] * 11 + [1] * 11, keeper=keeper)
    level = scene(team_shape(0), ball, [0] * 11 + [1] * 11, keeper=keeper)
    def kinds(tr):
        return set(analysis.analyse(*pipeline.apply_names(tr, {}))["mistake_counts"])
    assert "line" in kinds(broken)
    assert "line" not in kinds(level)


def test_little_footage_gives_no_verdict():
    tr = scene([(20, 30), (40, 30)], [(20, 30)] * 20, [0, 1])
    r = analysis.analyse(*pipeline.apply_names(tr, {}))
    assert {c["state"] for c in r["checks"]} == {"unknown"}
    assert r["weaknesses"] == [] and r["training"] == []
    assert report.build({"ours": "A", "theirs": "B", "played": "2026-01-01", "sample": False}, r)[:4] == b"%PDF"


def test_same_number_joins_two_tracks():
    n = 40
    tr = scene([(20, 30), (22, 30), (60, 30)], [(20, 30)] * n, [0, 0, 1])
    tr.xy[0, 20:] = np.nan
    tr.xy[1, :25] = np.nan
    names = {"A0": {"number": "9", "name": "Sipho"}, "A1": {"number": "9"}, "B2": {"ignore": True}}
    assert pipeline.clashes(tr, names) == []
    joined, labels = pipeline.apply_names(tr, names)
    assert len(joined.team) == 1 and labels[0]["label"] == "Sipho"
    assert np.isfinite(joined.xy[0, :, 0]).sum() == 35
    tr.xy[1] = (50, 50)
    assert pipeline.clashes(tr, names)


def test_every_issue_has_an_exercise():
    assert set(drills.FOR_ISSUE) == set(analysis.WEAK_TEXT)
    assert all(d in drills.DRILLS for ds in drills.FOR_ISSUE.values() for d in ds)
