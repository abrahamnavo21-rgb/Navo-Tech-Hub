import json

import numpy as np
import pytest

from app import report, store
from app.analysis import summary
from app.analysis.drills import DRILLS
from app.analysis.events import Match, movement
from app.analysis.tactics import RULES
from tests.sim import match


def compare(s, truth):
    left, right = list(s["passes"]), 0
    for t, team, ok in truth:
        hit = next((p for p in left if p["team"] == team and abs(p["t"] - t) < 0.7), None)
        if hit:
            left.remove(hit)
            right += hit["ok"] == ok
    return right / len(truth), len(left) / len(truth)


@pytest.mark.parametrize("flip", [False, True])
def test_passes_match_the_script(flip):
    res, truth = match(8, flip_half=flip)
    right, extra = compare(summary.build(res), truth)
    assert right > 0.9 and extra < 0.08


def keys(s):
    return {f["key"]: f for f in s["findings"]}


def test_line_gap_found_only_when_planted():
    assert "line_gap" not in keys(summary.build(match(12)[0]))
    f = keys(summary.build(match(12, line_gap=True)[0]))["line_gap"]
    assert f["level"] == "high" and f["count"] >= 5
    assert max(m["value"] for m in f["moments"]) > 18
    assert f["drills"] and all(m["snapshot"]["own"] for m in f["moments"])


def test_findings_survive_changing_ends():
    assert "line_gap" in keys(summary.build(match(12, line_gap=True, flip_half=True)[0]))


def test_risky_losses():
    a = keys(summary.build(match(20)[0])).get("risky_loss", {"count": 0})["count"]
    b = keys(summary.build(match(20, risky=True)[0]))["risky_loss"]["count"]
    assert b > 1.5 * a


def test_off_camera_players_are_not_called_missing():
    s = summary.build(match(12, line_gap=True, wide_view=False)[0])
    assert not {"line_gap", "block_gap", "free_man", "exposed"} & set(keys(s))


def test_short_video_gives_only_early_signs():
    s = summary.build(match(4, line_gap=True)[0])
    assert s["quality"]["short"] and {f["level"] for f in s["findings"] if f["key"] != "flank"} == {"early sign"}


def test_corrections_change_the_numbers():
    res, _ = match(4)
    a = summary.build(res)
    p = next(p for p in a["passes"] if p["team"] == "own" and p["ok"] and p["sure"])
    b = summary.build(res, dict(passes={p["key"]: "failed"}, names={"3": "Ama", "4": "ama "}))
    assert b["passing"]["own"]["ok"] == a["passing"]["own"]["ok"] - 1
    assert b["passing"]["own"]["failed"] == a["passing"]["own"]["failed"] + 1
    merged = [q for q in b["players"] if q["name"] == "Ama"]
    assert len(merged) == 1 and merged[0]["ids"] == [3, 4]
    c = summary.build(res, dict(passes={p["key"]: "remove"}))
    assert c["passing"]["own"]["total"] == a["passing"]["own"]["total"] - 1


def test_distance_of_a_known_run():
    res, _ = match(1)
    t = res["t"]
    res["tracks"] = [dict(id=1, team="own", role="player", t=t, box=None,
                          xy=np.c_[10 + 5 * np.minimum(t, 15), np.full(len(t), 30.0)])]
    mv = movement(Match(res), [1])
    assert mv["distance"] == pytest.approx(75, rel=0.03) and mv["top_kmh"] == pytest.approx(18, rel=0.05)


def test_no_ball_no_players_still_builds():
    res, _ = match(1)
    res["ball"][:] = np.nan
    res["ball_seen"][:] = False
    s = summary.build(res)
    assert s["passing"]["own"]["rate"] is None and s["possession"] is None and not s["findings"]
    res["tracks"] = []
    assert report.build(summary.build(res), dict(team="A", opponent="B"))[:4] == b"%PDF"


def test_store_and_pdf(tmp_path):
    res, _ = match(12, line_gap=True, risky=True)
    store.save(tmp_path, res)
    s = summary.build(store.load(tmp_path), dict(names={"3": "Kofi <b>Æ & Ñ"}))
    json.dumps(s, allow_nan=False)
    pdf = report.build(s, dict(team="A & <B>", opponent="C", title="", match_date=""))
    assert pdf[:4] == b"%PDF" and len(pdf) > 20000


def test_every_rule_has_drills():
    assert set(RULES) == set(DRILLS)
