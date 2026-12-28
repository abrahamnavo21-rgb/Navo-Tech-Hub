"""Turns tracking into coaching information: movement, passes, defence,
tactical mistakes and a training plan. The limits in CHECKS are coaching rules of
thumb, set just beyond what two professional matches showed; edit them to suit
the level you coach."""
import numpy as np

from .drills import DRILLS, FOR_ISSUE
from .passes import find_passes, possession, touches
from .pitch import BOX_DEPTH, BOX_WIDTH
from .tracker import OURS, THEIRS

HIGH_SPEED, SPRINT = 5.5, 7.0       # m/s (19.8 and 25.2 km/h)
MIN_PLAYERS = 8                     # our outfield players in view before judging team shape
HEAT = (21, 14)                     # heatmap cells

# id: (title, unit, from this value on "watch", from this value on "weakness")
CHECKS = {
    "block_length": ("Distance from deepest to highest player", "m", 36, 41),
    "block_width": ("Width of the team without the ball", "m", 42, 47),
    "line": ("Unevenness of the back line", "m", 5.0, 6.5),
    "pressure": ("Distance to the player on the ball in our half", "m", 5.5, 7.0),
    "outnumbered": ("Time outnumbered around the ball in our third", "%", 25, 40),
    "regain": ("Time to win the ball back", "s", 22, 30),
    "own_third_losses": ("Balls lost in our own third, per 10 min", "", 5.0, 7.0),
}


def view(tr):
    """Same positions, turned so that our team always attacks towards x = length."""
    flip = tr.direction < 0
    size = np.array([tr.length, tr.width], np.float32)
    xy = np.where(flip[None, :, None], size - tr.xy, tr.xy)
    ball = np.where(flip[:, None], size - tr.ball, tr.ball)
    return xy, ball


def runs(mask, t, least):
    """(first, last) frames of stretches where mask holds for at least `least` seconds."""
    out, start = [], None
    for i, m in enumerate(np.append(mask, False)):
        if m and start is None:
            start = i
        elif not m and start is not None:
            if t[i - 1] - t[start] >= least:
                out.append((start, i - 1))
            start = None
    return out


# ---------- movement ----------

def movement(tr, xy):
    players = []
    for n in range(len(tr.team)):
        there = np.flatnonzero(np.isfinite(xy[n, :, 0]))
        part = slice(there[0], there[-1] + 1)       # most tracks cover only a small part of the match
        p, t, period = xy[n, part], tr.t[part], tr.period[part]
        dt = np.diff(t)
        seen = np.isfinite(p[:, 0])
        step = np.linalg.norm(np.diff(p, axis=0), axis=1)
        ok = np.isfinite(step) & (dt < 1.0) & (np.diff(period) == 0)
        speed = np.where(ok, step / np.maximum(dt, 1e-3), np.nan)
        speed[speed > 10.5] = np.nan        # faster than any footballer: a tracking error
        good = np.isfinite(speed)
        dist = float(step[good].sum())
        minutes = float(dt[good].sum() / 60)
        fast = good & (np.nan_to_num(speed) >= HIGH_SPEED)
        sprints = runs(np.nan_to_num(speed) >= SPRINT, t[1:], 0.55)
        heat, _, _ = np.histogram2d(p[seen, 0], p[seen, 1], bins=HEAT, range=((0, tr.length), (0, tr.width)))
        # The fastest single step is mostly noise, so use the best speed held for about half a second.
        held = np.nan
        w = max(2, int(round(0.6 / tr.dt)))
        if len(speed) >= w:
            windows = np.lib.stride_tricks.sliding_window_view(speed, w).min(1)
            held = np.nanmax(windows) if np.isfinite(windows).any() else np.nan
        players.append({
            "minutes": round(minutes, 2), "distance": round(dist), "per_min": round(dist / minutes) if minutes > 0.05 else 0,
            "top_speed": round(float(held) * 3.6, 1) if np.isfinite(held) else None,
            "fast_distance": round(float(step[fast].sum())), "sprints": len(sprints),
            "x": round(float(np.nanmean(p[seen, 0])), 1), "y": round(float(np.nanmean(p[seen, 1])), 1),
            "heat": (heat / max(heat.sum(), 1)).round(4).tolist(),
        })
    return players


# ---------- passes ----------

def pass_summary(passes, L):
    def side(team):
        mine = [p for p in passes if p["team"] == team]
        good = [p for p in mine if p["ok"]]
        def part(sel):
            s = [p for p in mine if sel(p)]
            return {"total": len(s), "ok": sum(p["ok"] for p in s)}
        return {
            "total": len(mine), "ok": len(good), "failed": len(mine) - len(good),
            "rate": round(100 * len(good) / len(mine)) if mine else None,
            "forward": part(lambda p: p["gain"] > 5), "back": part(lambda p: p["gain"] < -5),
            "sideways": part(lambda p: abs(p["gain"]) <= 5),
            "long": part(lambda p: p["length"] >= 25), "short": part(lambda p: p["length"] < 25),
            "own_third": part(lambda p: p["ax0"] < L / 3), "middle": part(lambda p: L / 3 <= p["ax0"] < 2 * L / 3),
            "final_third": part(lambda p: p["ax0"] >= 2 * L / 3),
        }
    return {"ours": side(OURS), "theirs": side(THEIRS)}


# ---------- defence and mistakes ----------

def _shape(tr, xy):
    """Per frame: our outfield count, block length and width, evenness of the back four."""
    mine = xy[(tr.team == OURS) & ~tr.keeper]
    T = len(tr.t)
    count = np.isfinite(mine[:, :, 0]).sum(0) if len(mine) else np.zeros(T, int)
    length, width, uneven = (np.full(T, np.nan) for _ in range(3))
    ok = count >= MIN_PLAYERS
    if ok.any():
        m = mine[:, ok]
        length[ok] = np.nanmax(m[:, :, 0], 0) - np.nanmin(m[:, :, 0], 0)
        width[ok] = np.nanmax(m[:, :, 1], 0) - np.nanmin(m[:, :, 1], 0)
        deep = np.sort(np.where(np.isfinite(m[:, :, 0]), m[:, :, 0], 1e3), axis=0)[:4]
        uneven[ok] = deep.max(0) - deep.min(0)
    return count, length, width, uneven


def _nearest(xy, point):
    d = np.linalg.norm(xy - point[None], axis=2)
    return np.min(np.where(np.isfinite(d), d, np.inf), axis=0) if len(d) else np.full(len(point), np.inf)


def defend(tr, xy, ball, spells, who):
    """Returns (checks, entries, mistakes, assessed seconds)."""
    t, L, W = tr.t, tr.length, tr.width
    dt = tr.dt
    count, length, width, uneven = _shape(tr, xy)
    bx = np.nan_to_num(ball[:, 0], nan=-1.0)
    known = np.isfinite(ball[:, 0])
    theirs = (who == THEIRS) & known
    shape_ok = theirs & (count >= MIN_PLAYERS)
    ours_xy, opp_xy = xy[tr.team == OURS], xy[tr.team == THEIRS]
    field_xy = xy[(tr.team == OURS) & ~tr.keeper]
    minutes = float(known.sum() * dt / 60)
    values, mistakes = {}, []

    def note(kind, a, b, level, title, detail, better, player=None):
        mistakes.append({"kind": kind, "t0": float(t[a]), "t1": float(t[b]), "level": round(float(level), 2),
                         "title": title, "detail": detail, "better": better, "player": player,
                         "x": round(float(ball[a, 0]), 1) if known[a] else None,
                         "y": round(float(ball[a, 1]), 1) if known[a] else None})

    # Team shape, judged only while enough of the team is in view.
    if shape_ok.sum() * dt >= 20:
        values["block_length"] = np.nanmean(length[shape_ok])
        values["block_width"] = np.nanmean(width[shape_ok])
        settled = shape_ok & (bx < 0.6 * L)
        if settled.sum() * dt >= 10:
            values["line"] = np.nanmedian(uneven[settled])
    for a, b in runs(shape_ok & (np.nan_to_num(length) > 50), t, 2.5):
        peak = float(np.nanmax(length[a:b + 1]))
        note("block_length", a, b, peak / 50, "Team stretched",
             f"{peak:.0f} m between the deepest and highest outfield player while the opponent had the ball.",
             "Forwards drop to halfway or defenders step up, so the lines stay 10–15 m apart.")

    # Pressure on the ball in our half.
    press = _nearest(field_xy, ball)
    zone = theirs & (bx < L / 2) & (bx >= 0) & (count >= 5)
    owner = np.full(len(t), -1)
    for p, a, b in spells:
        owner[a:b + 1] = p
    held = zone & (owner >= 0)
    if held.sum() * dt >= 10:
        values["pressure"] = np.minimum(press[held], 20).mean()
    for a, b in runs(held & (press > 6.5) & tr.ball_seen, t, 1.4):
        near = float(np.mean(np.minimum(press[a:b + 1], 25)))
        note("pressure", a, b, near / 6.5 + (L / 2 - bx[a]) / L, "No pressure on the ball",
             f"The opponent had the ball {bx[a]:.0f} m from our goal line for {t[b] - t[a]:.1f} s with nobody closer than about {near:.0f} m.",
             "The nearest player closes down while the next one covers behind.")

    # Numbers around the ball in our third.
    third = theirs & (bx < L / 3) & (bx >= 0) & (count >= 5)
    if third.sum() * dt >= 8:
        def close(group):
            d = np.linalg.norm(group - ball[None], axis=2)
            return (np.where(np.isfinite(d), d, 99) < 12).sum(0)
        values["outnumbered"] = 100 * (close(opp_xy) > close(field_xy))[third].mean()

    # Free opponents in our penalty area.
    in_box = ((opp_xy[:, :, 0] < BOX_DEPTH) & (opp_xy[:, :, 0] > 0) & (np.abs(opp_xy[:, :, 1] - W / 2) < BOX_WIDTH / 2))
    danger = theirs & (bx < 38) & (bx >= 0) & (count >= 5)
    for n in range(len(opp_xy)):
        here = in_box[n] & danger
        if not here.any():
            continue
        at = np.flatnonzero(here)
        free = np.zeros(len(t))
        free[at] = _nearest(field_xy[:, at], opp_xy[n, at])
        for a, b in runs(here & (free > 4.5), t, 0.7):
            gap = float(np.min(np.minimum(free[a:b + 1], 25)))
            note("marking", a, b, 1.2 + gap / 8, "Opponent free in the box",
                 f"An opponent was in our penalty area with nobody within {gap:.0f} m while their team had the ball.",
                 "Each defender picks up a player early and stays goal side.")

    # One defender much deeper than the rest keeps attackers onside.
    if len(field_xy) >= MIN_PLAYERS:
        deep = np.sort(np.where(np.isfinite(field_xy[:, :, 0]), field_xy[:, :, 0], 1e3), axis=0)
        behind = ((opp_xy[:, :, 0] > deep[0]) & (opp_xy[:, :, 0] < deep[1] - 0.5)).sum(0)
        broken = shape_ok & (deep[1] - deep[0] > 7) & (deep[1] < 60) & (behind > 0) & (bx < 65) & (bx > deep[1])
        for a, b in runs(broken, t, 0.9):
            gap = float(np.max((deep[1] - deep[0])[a:b + 1]))
            note("line", a, b, gap / 7, "Broken defensive line",
                 f"One defender was {gap:.0f} m deeper than the next and kept an attacker onside.",
                 "Step up together on the call of one centre back.")

    # Losses of the ball.
    lost = []
    for i in range(len(spells) - 1):
        (p, a0, a1), (q, b0, _) = spells[i], spells[i + 1]
        if tr.team[p] != OURS or tr.team[q] != THEIRS or t[b0] - t[a1] > 6 or tr.period[a1] != tr.period[b0]:
            continue
        # The opponent must keep it: more than half of the next 3 seconds.
        after = who[b0:b0 + max(2, int(3 / dt))]
        if (after == THEIRS).mean() < 0.5:
            continue
        lost.append((i, p, a1, b0))
    deep_losses = [l for l in lost if known[l[2]] and bx[l[2]] < L / 3]
    if minutes >= 4:
        values["own_third_losses"] = 10 * len(deep_losses) / minutes
    for i, p, a, b in deep_losses:
        central = abs(ball[a, 1] - W / 2) < 17
        note("own_third_losses", a, b, 1.3 + (L / 3 - bx[a]) / 30 + 0.4 * central, "Ball lost in our own third",
             f"Lost {bx[a]:.0f} m from our goal line" + (", in the middle of the pitch." if central else ", near the side."),
             "Play the simple pass earlier, use the goalkeeper, or go long on purpose.", int(p))
    regain = []
    for i, p, a, b in lost:
        back = np.flatnonzero((who[b:] == OURS) & (tr.period[b:] == tr.period[b]))
        if len(back):
            regain.append(min(t[b + back[0]] - t[b], 60))
        if count[a] >= MIN_PLAYERS and tr.ball_seen[a]:
            mates = np.linalg.norm(ours_xy[:, a] - ball[a], axis=1)
            mates = np.sort(mates[np.isfinite(mates)])
            foes = np.linalg.norm(opp_xy[:, a] - ball[a], axis=1)
            if len(mates) > 1 and mates[1] > 15 and np.nansum(foes < 6) >= 2:
                note("isolated", a, b, mates[1] / 14, "Player left alone on the ball",
                     f"The nearest teammate was {mates[1]:.0f} m away, with {int(np.nansum(foes < 6))} opponents close by.",
                     "Two teammates offer a short pass at different angles.", int(p))
        if known[a] and bx[a] > 0.45 * L:
            later = np.flatnonzero((t[b:] - t[b] < 12) & (who[b:] == THEIRS) & (bx[b:] < L / 3) & (bx[b:] >= 0))
            if len(later):
                j = b + later[0]
                if tr.period[j] == tr.period[a] and count[j] >= MIN_PLAYERS and (who[b:j] == THEIRS).mean() > 0.7:
                    cover = int((field_xy[:, j, 0] < bx[j]).sum())
                    if cover <= 4:
                        note("counter", a, j, 1.6 + (5 - cover) * 0.25, "Caught by a counter-attack",
                             f"{t[j] - t[a]:.0f} s after we lost the ball it was in our third, with only {cover} outfield players behind it.",
                             "Keep three defenders and a midfielder behind the ball when attacking.", int(p))
    if len(regain) >= 5:
        values["regain"] = float(np.mean(regain))

    # Where the opponent gets into our third.
    lanes = {"left": 0, "centre": 0, "right": 0}
    last = -99.0
    for i in range(1, len(t)):
        if theirs[i] and bx[i] < L / 3 <= bx[i - 1] and known[i - 1]:
            if t[i] - last > 5:
                y = ball[i, 1]
                lanes["left" if y < W / 3 else "right" if y > 2 * W / 3 else "centre"] += 1
            last = t[i]

    checks = []
    for key, (title, unit, watch, weak) in CHECKS.items():
        v = values.get(key)
        state = "unknown" if v is None or not np.isfinite(v) else "weak" if v >= weak else "watch" if v >= watch else "good"
        checks.append({"id": key, "title": title, "unit": unit, "limit": watch, "state": state,
                       "value": None if state == "unknown" else round(float(v), 1)})
    return checks, lanes, mistakes, float(shape_ok.sum() * dt)


def pick_mistakes(found, per_kind=5, total=20):
    """The clearest examples of each kind, without repeats of the same moment."""
    kept, counts = [], {}
    distinct = []
    for m in sorted(found, key=lambda m: -m["level"]):
        if any(m["kind"] == k["kind"] and abs(m["t0"] - k["t0"]) < 8 for k in distinct):
            continue
        distinct.append(m)
        counts[m["kind"]] = counts.get(m["kind"], 0) + 1
        if counts[m["kind"]] <= per_kind:
            kept.append(m)
    return sorted(kept[:total], key=lambda m: m["t0"]), counts


WEAK_TEXT = {
    "block_length": ("Too much space between the lines", "Opponents can receive between midfield and defence."),
    "block_width": ("Team too wide without the ball", "Gaps open between defenders, so passes go through the middle."),
    "line": ("Uneven back line", "A deep defender keeps attackers onside and opens space in front."),
    "pressure": ("Too little pressure on the ball", "Opponents have time to look up and choose a pass."),
    "outnumbered": ("Outnumbered around the ball", "Opponents have a spare player close to our goal."),
    "regain": ("Slow to win the ball back", "Opponents keep long spells of possession after we lose it."),
    "own_third_losses": ("Losing the ball near our own goal", "Each loss here starts an attack close to our goal."),
    "marking": ("Opponents free in our penalty area", "Attackers can shoot or head without being challenged."),
    "counter": ("Exposed to counter-attacks", "Too few players stay behind the ball when we attack."),
    "isolated": ("Player on the ball left alone", "Without a short option the ball is lost."),
    "flank_left": ("Attacked down our left", "Most entries into our third come on this side."),
    "flank_right": ("Attacked down our right", "Most entries into our third come on this side."),
    "centre": ("Attacked through the middle", "Most entries into our third come through the centre."),
    "completion": ("Passes going astray", "Too many passes do not reach a teammate."),
    "forward": ("Forward passes failing", "The team loses the ball when it tries to move up the pitch."),
}


def weaknesses(checks, lanes, counts, passes, minutes):
    """Ranked list of problems, each with its evidence."""
    out = []
    def add(key, level, evidence):
        title, why = WEAK_TEXT[key]
        out.append({"id": key, "title": title, "why": why, "evidence": evidence,
                    "severity": "high" if level >= 2 else "medium", "score": round(float(level), 2),
                    "area": "passing" if key in ("completion", "forward") else "defence"})
    for c in checks:
        if c["state"] in ("weak", "watch"):
            _, _, watch, weak = CHECKS[c["id"]]
            add(c["id"], 1 + (c["value"] - watch) / (weak - watch), f"{c['title']}: {c['value']:g} {c['unit']}".strip() + f" (aim for under {watch:g})")
    scale = max(minutes, 10) / 10
    # Usual rate per 10 minutes; twice that is a serious problem.
    for key, usual, words in (("marking", 2.0, "moments with an opponent free in our box"),
                              ("counter", 1.2, "counter-attacks against few defenders"),
                              ("isolated", 1.0, "balls lost by a player without support")):
        n = counts.get(key, 0)
        if n >= 2 and n / scale >= usual:
            add(key, min(3.0, n / scale / usual), f"{n} {words}")
    n = sum(lanes.values())
    if n >= 6:
        lane = max(lanes, key=lanes.get)
        share = lanes[lane] / n
        if share >= 0.5:
            add({"left": "flank_left", "right": "flank_right", "centre": "centre"}[lane], 1 + (share - 0.5) * 4,
                f"{lanes[lane]} of {n} entries into our third")
    if passes["total"] >= 25:
        if passes["rate"] < 72:
            add("completion", 1 + (72 - passes["rate"]) / 12, f"{passes['ok']} of {passes['total']} passes completed ({passes['rate']}%)")
        f = passes["forward"]
        if f["total"] >= 12 and f["ok"] / f["total"] < 0.6:
            add("forward", 1 + (0.6 - f["ok"] / f["total"]) * 5, f"{f['ok']} of {f['total']} forward passes completed")
    return sorted(out, key=lambda w: -w["score"])


def training(weak):
    """Two sessions built from the biggest problems."""
    chosen, reasons = [], {}
    for w in weak:
        for d in FOR_ISSUE[w["id"]]:
            reasons.setdefault(d, []).append(w["title"])
            if d not in chosen:
                chosen.append(d)
    chosen = chosen[:4]
    if not chosen:
        return []
    def item(d):
        return {"id": d, **DRILLS[d], "because": reasons.get(d, [])}
    sessions = [chosen[:2], chosen[2:]] if len(chosen) > 2 else [chosen]
    return [{"title": f"Session {i + 1}", "drills": [item(d) for d in s] + [item("shape_game")],
             "minutes": sum(DRILLS[d]["minutes"] for d in s) + DRILLS["shape_game"]["minutes"]}
            for i, s in enumerate(sessions)]


def quality(tr, assessed):
    """How much of the match the numbers rest on, in words a coach can use."""
    seen = np.isfinite(tr.xy[:, :, 0]).sum(0) if len(tr.team) else np.zeros(len(tr.t))
    ball = float(tr.ball_seen.mean()) if len(tr.t) else 0.0
    players = float(seen.mean()) if len(seen) else 0.0
    notes = []
    if tr.located < 0.9:
        notes.append(f"{100 - round(tr.located * 100)}% of the video could not be placed on the pitch (close-ups, replays, cuts or blur) and is left out.")
    # The ball is out of play for a third of a normal match, so even perfect footage stays below about 65%.
    if ball < 0.35:
        notes.append(f"The ball was visible in only {round(ball * 100)}% of the video. Passes are undercounted and completion may read too low.")
    if players < 16:
        notes.append(f"On average {players:.0f} players were in view. Movement totals cover only the time each player was on camera.")
    if len(tr.team) > 40:
        notes.append(f"Players who left the picture were picked up again as new people, so the {len(tr.team)} tracks belong to far fewer players. "
                     "Team results are not affected. For totals per player, give the tracks their shirt numbers on the Players tab of the app.")
    if assessed < 60:
        notes.append("There was little footage with most of our team in view while defending, so team shape is judged on a small sample.")
    if len(tr.t) and tr.t[-1] - tr.t[0] < 600:
        notes.append("This is a short clip. Treat the results as a look at these moments, not as a verdict on the match.")
    level = "good" if tr.located > 0.85 and ball > 0.35 and players >= 16 else "limited" if tr.located > 0.5 and ball > 0.15 else "poor"
    return {"level": level, "located": round(tr.located * 100), "ball": round(ball * 100), "players": round(players, 1),
            "defending_seconds": round(assessed), "notes": notes}


def analyse(tr, labels):
    """Everything the app and the PDF show. labels: one dict per player (key, name, number)."""
    xy, ball = view(tr)
    spells = touches(tr)
    who = possession(tr, spells)
    passes = find_passes(tr, spells)
    for p in passes:        # attacking direction of our team, for drawing and zones
        flip = tr.direction[p["start"]] < 0
        for end in "01":
            p["ax" + end] = p["x" + end]
            if flip != (p["team"] == THEIRS):
                p["ax" + end] = tr.length - p["x" + end]
            p["ay" + end] = p["y" + end] if flip == (p["team"] == THEIRS) else tr.width - p["y" + end]
        p["t"] = float(tr.t[p["start"]])
        p["t1"] = float(tr.t[p["end"]])
    summary = pass_summary(passes, tr.length)
    checks, lanes, found, assessed = defend(tr, xy, ball, spells, who)
    mistakes, counts = pick_mistakes(found)
    known = who >= 0
    minutes = float(known.sum() * tr.dt / 60)
    weak = weaknesses(checks, lanes, counts, summary["ours"], minutes)
    players = movement(tr, xy)
    for n, p in enumerate(players):
        mine = [q for q in passes if q["from"] == n]
        p.update(labels[n], index=n, team=int(tr.team[n]), keeper=bool(tr.keeper[n]), passes=len(mine),
                 passes_ok=sum(q["ok"] for q in mine), received=sum(q["to"] == n and q["ok"] for q in passes),
                 forward=sum(q["ok"] and q["gain"] > 5 for q in mine))
    keep = ("t", "t1", "from", "to", "team", "ok", "out", "length", "gain", "ax0", "ay0", "ax1", "ay1")
    return {
        "length": tr.length, "width": tr.width, "duration": float(tr.t[-1] - tr.t[0]) if len(tr.t) else 0.0,
        "quality": quality(tr, assessed),
        "possession": round(100 * float((who == OURS).sum() / known.sum())) if known.any() else None,
        "players": players, "passes": [{k: round(p[k], 2) if isinstance(p[k], float) else p[k] for k in keep} for p in passes],
        "pass_summary": summary, "checks": checks, "entries": lanes, "mistakes": mistakes, "mistake_counts": counts,
        "weaknesses": weak, "training": training(weak),
    }
