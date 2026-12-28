"""Pipeline result + the coach's corrections -> everything the page and PDF show."""
import numpy as np

from .drills import DRILLS, plan
from .events import Match, events, movement, possession, touches
from .tactics import analyse


def build(res, edits=None):
    """edits = {"names": {track id: name}, "passes": {key: "ok"|"failed"|"remove"}}"""
    edits = edits or {}
    names = {int(k): v.strip() for k, v in edits.get("names", {}).items() if v and v.strip()}
    m = Match(res)
    segs = touches(m)
    evs, fixes = [], edits.get("passes", {})
    for e in events(m, segs):
        fix = fixes.get(e["key"])
        if fix == "remove":
            continue
        if fix in ("ok", "failed"):
            if e["ok"] != (fix == "ok"):
                e.update(ok=fix == "ok", why="corrected by coach")
            e.update(sure=True, checked=True)
        evs.append(e)
    team = possession(m, segs)
    # unconfirmed ball losses must not drive conclusions about mistakes
    findings, extra = analyse(m, team, segs, [e for e in evs if e["sure"]])
    for f in findings:
        f["drills"] = DRILLS[f["key"]]
    passes = [e for e in evs if e["kind"] == "pass"]

    groups = {}
    for tid, k in m.tracks.items():
        key = (k["team"], names[tid].casefold()) if tid in names else (k["team"], tid)
        groups.setdefault(key, []).append(tid)
    players = []
    for (side, key), ids in groups.items():
        mv = movement(m, ids)
        named = ids[0] in names
        if mv["seconds"] < 3 and not named:
            continue
        mine = [p for p in passes if p["player"] in ids and p["sure"]]
        players.append(dict(mv, ids=ids, team=side, role=m.tracks[ids[0]]["role"], named=named,
                            name=names.get(ids[0], f"Player {ids[0]}"),
                            passes=len(mine), passes_ok=sum(p["ok"] for p in mine),
                            heat=_heat(m, ids)))
    players.sort(key=lambda p: (p["team"] != "own", not p["named"], -p["seconds"]))
    label = {i: p["name"] for p in players for i in p["ids"]}
    for p in passes:
        p["from_name"], p["to_name"] = label.get(p["player"], "Player ?"), label.get(p["to"], "") if p["to"] else ""

    known = [x for x in team if x]
    seen = float(m.valid.mean())
    ball = float(np.isfinite(m.ball[m.valid, 0]).mean()) if m.valid.any() else 0.0
    secs = float(m.valid.sum() * m.dt)
    return dict(
        minutes=round(secs / 60, 1), L=m.L, W=m.W,
        quality=dict(pitch=round(seen, 2), ball=round(ball, 2), short=secs < 600,
                     possession_known=round(len(known) / max(1, len(team)), 2),
                     players_seen=round(float(np.mean([len(m.players(i, "own")[0]) for i in np.flatnonzero(m.valid)])), 1)),
        possession=dict(own=round(100 * known.count("own") / len(known)), opp=round(100 * known.count("opp") / len(known)))
        if len(known) * m.dt > 20 else None,
        passing={s: _passing([p for p in passes if p["team"] == s]) for s in ("own", "opp")},
        passes=passes, players=players, findings=findings, plan=plan(findings), entries=extra["entries"],
        judged=extra["judged"],
    )


def _passing(ps):
    sure = [p for p in ps if p["sure"]]
    ok = sum(p["ok"] for p in sure)
    return dict(total=len(sure), ok=ok, failed=len(sure) - ok, rate=round(100 * ok / len(sure)) if len(sure) >= 8 else None,
                to_check=len(ps) - len(sure),
                forward=sum(p["end"][0] - p["start"][0] > 5 for p in sure))


def _heat(m, ids, nx=21, ny=14):
    pts = np.concatenate([m.tracks[i]["xy"] for i in ids])
    h, _, _ = np.histogram2d(pts[:, 0], pts[:, 1], bins=(nx, ny), range=((0, m.L), (0, m.W)))
    return (h / max(1, h.max())).round(2).tolist()
