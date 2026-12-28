"""The PDF performance report."""
import io
import os
from datetime import date
from xml.sax.saxutils import escape

from reportlab.graphics.shapes import Circle, Drawing, Line, PolyLine, Rect, String
from reportlab.lib.colors import HexColor, white
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (BaseDocTemplate, CondPageBreak, Frame, KeepTogether, PageBreak, PageTemplate, Paragraph,
                                Spacer, Table, TableStyle)

from .pitch import markings

INK, MUTED, GRID, AXIS = HexColor("#191919"), HexColor("#666666"), HexColor("#e7e7e7"), HexColor("#c2c2c2")
OURS, THEIRS, NAVY = HexColor("#257de0"), HexColor("#f47230"), HexColor("#0b1020")
RAMP = ["#ffffff", "#cce3fd", "#9dc8f7", "#6aabf1", "#338ced", "#2370cd", "#1757ac", "#0e3d7e"]
STATE = {"good": ("#0aac23", "Good"), "watch": ("#fbb315", "Watch"), "weak": ("#dc3c3d", "Weakness"), "unknown": ("#c2c2c2", "Not enough footage")}

FONT, BOLD = "Helvetica", "Helvetica-Bold"
for _dir in ("/usr/share/fonts/truetype/dejavu", "/usr/share/fonts/dejavu"):
    if os.path.exists(f"{_dir}/DejaVuSans.ttf") and os.path.exists(f"{_dir}/DejaVuSans-Bold.ttf"):
        pdfmetrics.registerFont(TTFont("Body", f"{_dir}/DejaVuSans.ttf"))     # covers names in many languages
        pdfmetrics.registerFont(TTFont("Body-Bold", f"{_dir}/DejaVuSans-Bold.ttf"))
        pdfmetrics.registerFontFamily("Body", normal="Body", bold="Body-Bold", italic="Body", boldItalic="Body-Bold")
        FONT, BOLD = "Body", "Body-Bold"
        break


def _style(name, size, lead, color=INK, font=None, **kw):
    return ParagraphStyle(name, fontName=font or FONT, fontSize=size, leading=lead, textColor=color, **kw)


P = _style("p", 8.8, 13)
SMALL = _style("small", 7.4, 10.4, MUTED)
H1 = _style("h1", 17, 22, font=BOLD, spaceAfter=3)
H2 = _style("h2", 10.8, 15, font=BOLD, spaceBefore=9, spaceAfter=4)
CELL = _style("cell", 7.8, 10.6)
NUM = _style("num", 7.8, 10.6, alignment=TA_RIGHT)
HEAD = _style("head", 7, 9, MUTED)
HEADR = _style("headr", 7, 9, MUTED, alignment=TA_RIGHT)
WIDTH = A4[0] - 36 * mm


def text(value, style=P):
    return Paragraph(escape(str(value)), style)


def clock(seconds):
    s = int(seconds)
    return f"{s // 3600}:{s // 60 % 60:02}:{s % 60:02}" if s >= 3600 else f"{s // 60}:{s % 60:02}"


def fit(s, n):
    return s if len(s) <= n else s[:n - 1] + "…"


class Pitch:
    """A pitch drawing. Our team attacks to the right."""

    def __init__(self, width, L, W, arrow=True, line=AXIS):
        self.k = width / L
        self.L, self.W = L, W
        self.foot = 11 if arrow else 1
        self.d = Drawing(width, W * self.k + self.foot + 1)
        self.line = line
        self.arrow = arrow

    def at(self, x, y):
        return x * self.k, self.foot + (self.W - y) * self.k

    def lines(self):
        for pts in markings(self.L, self.W):
            flat = [v for x, y in pts for v in self.at(x, y)]
            self.d.add(PolyLine(flat, strokeColor=self.line, strokeWidth=0.6, fillColor=None))
        if self.arrow:
            self.d.add(String(0, 2, "Our team attacks to the right →" if FONT == "Body" else "Our team attacks to the right",
                              fontName=FONT, fontSize=6.4, fillColor=MUTED))
        return self

    def dot(self, x, y, color, r=2.4, label=None, inside=None):
        px, py = self.at(x, y)
        self.d.add(Circle(px, py, r, fillColor=color, strokeColor=white, strokeWidth=0.8))
        if inside:
            self.d.add(String(px, py - 2.3, inside, fontName=BOLD, fontSize=6.6, fillColor=white, textAnchor="middle"))
        if label:
            self.d.add(String(px, py - r - 7, label, fontName=FONT, fontSize=6, fillColor=INK, textAnchor="middle"))

    def move(self, x0, y0, x1, y1, color, width=0.7):
        a, b = self.at(x0, y0), self.at(x1, y1)
        self.d.add(Line(*a, *b, strokeColor=color, strokeWidth=width))
        self.d.add(Circle(*b, 1.3, fillColor=color, strokeColor=None))

    def heat(self, cells):
        cols, rows = len(cells), len(cells[0])
        top = max(max(c) for c in cells) or 1
        w, h = self.L / cols, self.W / rows
        for i, col in enumerate(cells):
            for j, v in enumerate(col):
                step = min(len(RAMP) - 1, int(round((v / top) ** 0.6 * (len(RAMP) - 1))))
                if step:
                    x, y = self.at(i * w, (j + 1) * h)
                    self.d.add(Rect(x, y, w * self.k, h * self.k, fillColor=HexColor(RAMP[step]), strokeColor=None))


def table(head, rows, widths, numeric=()):
    data = [[text(h, HEADR if i in numeric else HEAD) for i, h in enumerate(head)]]
    data += [[c if not isinstance(c, (str, int, float)) else text(c, NUM if i in numeric else CELL) for i, c in enumerate(r)] for r in rows]
    return Table(data, [w * WIDTH for w in widths], repeatRows=1, style=TableStyle([
        ("LINEBELOW", (0, 0), (-1, 0), 0.8, AXIS), ("LINEBELOW", (0, 1), (-1, -1), 0.4, GRID),
        ("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3),
        ("TOPPADDING", (0, 0), (-1, -1), 2.6), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]))


def badge(state):
    color, word = STATE[state]
    d = Drawing(82, 10)
    d.add(Circle(4, 4.4, 3.2, fillColor=HexColor(color), strokeColor=None))
    d.add(String(11, 1.8, word, fontName=FONT, fontSize=7.4, fillColor=INK))
    return d


def tiles(items):
    top = [Paragraph(escape(v), _style("tv", 17, 21, font=BOLD)) for _, v, _ in items]
    name = [text(n, SMALL) for n, _, _ in items]
    note = [text(x, SMALL) for _, _, x in items]
    return Table([name, top, note], [WIDTH / len(items)] * len(items), style=TableStyle([
        ("LEFTPADDING", (0, 0), (-1, -1), 8), ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 2),
        ("LINEBEFORE", (0, 0), (-1, -1), 1.2, GRID), ("VALIGN", (0, 0), (-1, -1), "TOP")]))


def key(items):
    d = Drawing(WIDTH, 11)
    x = 0
    for color, word in items:
        d.add(Circle(x + 3.5, 4.5, 3, fillColor=color, strokeColor=None))
        d.add(String(x + 10, 2, word, fontName=FONT, fontSize=7.2, fillColor=INK))
        x += 24 + pdfmetrics.stringWidth(word, FONT, 7.2)
    return d


def side_by_side(cells, titles, columns):
    rows = []
    for i in range(0, len(cells), columns):
        pad = [""] * (columns - len(cells[i:i + columns]))
        rows += [titles[i:i + columns] + pad, cells[i:i + columns] + pad]
    return Table(rows, [WIDTH / columns] * columns, style=TableStyle([
        ("LEFTPADDING", (0, 0), (-1, -1), 0), ("RIGHTPADDING", (0, 0), (-1, -1), 4), ("TOPPADDING", (0, 0), (-1, -1), 3),
        ("BOTTOMPADDING", (0, 0), (-1, -1), 1)]))


def _main_players(r, team, most):
    """The players seen longest, listed from goalkeeper to forward."""
    mine = sorted((p for p in r["players"] if p["team"] == team), key=lambda p: -p["minutes"])[:most]
    return sorted(mine, key=lambda p: (not p["keeper"], p["x"]))


def build(match, r):
    """Returns the PDF as bytes."""
    ours, theirs = match["ours"], match["theirs"]
    L, W = r["length"], r["width"]
    s, q = r["pass_summary"]["ours"], r["quality"]
    names = {p["index"]: p["label"] for p in r["players"]}
    squad = _main_players(r, 0, 16)
    blind = all(c["state"] == "unknown" for c in r["checks"])
    story = []
    add = story.append

    # ---------- summary ----------
    add(Spacer(1, 25 * mm))
    if match["sample"]:
        add(text("Sample report. The match and every number in it are invented, to show what a report looks like.", _style("warn", 9, 13, font=BOLD, spaceAfter=6)))
    rate = f"{s['rate']}%" if s["rate"] is not None else "–"
    add(tiles([
        ("Possession", f"{r['possession']}%" if r["possession"] is not None else "–", "of time with a clear owner"),
        ("Passes completed", rate, f"{s['ok']} good, {s['failed']} failed"),
        ("Distance, whole team", f"{sum(p['distance'] for p in r['players'] if p['team'] == 0) / 1000:.1f} km", "while on camera"),
        ("Video analysed", clock(r["duration"]), {"good": "good footage", "limited": "limited footage", "poor": "poor footage"}[q["level"]])]))
    add(text("What to work on first", H2))
    if r["weaknesses"]:
        for i, w in enumerate(r["weaknesses"][:4], 1):
            add(KeepTogether([Paragraph(f"<b>{i}. {escape(w['title'])}</b> · {'high' if w['severity'] == 'high' else 'medium'} priority", P),
                              text(f"{w['why']} {w['evidence']}.", SMALL), Spacer(1, 5)]))
    elif blind:
        add(text("There was not enough footage of the team defending to judge its weaknesses. Longer or wider video is needed."))
    else:
        add(text("No clear weakness stood out in this footage. The moments in the tactical section are still worth reviewing."))
    add(text("Average positions", H2))
    m = Pitch(WIDTH * 0.86, L, W).lines()
    for p in _main_players(r, 1, 11):
        m.dot(p["x"], p["y"], THEIRS, 4)
    for p in _main_players(r, 0, 11):
        m.dot(p["x"], p["y"], OURS, 7, inside=(p["number"] or "")[:2] or None, label=fit(p["name"] or ("" if p["number"] else p["label"]), 14))
    add(key([(OURS, ours), (THEIRS, theirs)]))
    add(m.d)
    if q["notes"]:
        add(text("Before you read the numbers", H2))
        for n in q["notes"]:
            add(text("• " + n, SMALL))

    # ---------- movement ----------
    add(PageBreak())
    add(text("Player movement", H1))
    add(text(f"{ours}. Distances count only the time each player was visible, so compare players by metres per minute.", SMALL))
    add(Spacer(1, 4))
    add(table(["Player", "Minutes seen", "Distance (m)", "Metres / min", "Fast running (m)", "Sprints", "Top speed (km/h)"],
              [[fit(p["label"], 26), f"{p['minutes']:.1f}", f"{p['distance']:,}", p["per_min"], p["fast_distance"], p["sprints"],
                p["top_speed"] if p["top_speed"] is not None else "–"] for p in squad],
              [.28, .12, .12, .12, .13, .1, .13], range(1, 7)))
    add(Spacer(1, 3))
    add(text("Fast running is above 19.8 km/h. A sprint is above 25.2 km/h for at least half a second. Speeds from video are estimates.", SMALL))
    if squad:
        maps, titles = [], []
        for p in squad[:12]:
            h = Pitch(WIDTH / 4 - 6, L, W, arrow=False)
            h.heat(p["heat"])
            maps.append(h.lines().d)
            titles.append(text(fit(p["label"], 20), CELL))
        add(KeepTogether([text("Where each player spent their time", H2), side_by_side(maps, titles, 4),
                          text("Darker means more time there. Our team attacks to the right.", SMALL)]))

    # ---------- passes ----------
    add(PageBreak())
    add(text("Passing", H1))
    add(text(f"{ours} completed {s['ok']} of {s['total']} passes. {theirs} completed {r['pass_summary']['theirs']['ok']} of {r['pass_summary']['theirs']['total']}.", P))
    mine = [p for p in r["passes"] if p["team"] == 0]
    maps, titles = [], []
    for ok, word, color in ((True, "Successful", OURS), (False, "Unsuccessful", HexColor("#dc3c3d"))):
        part = [p for p in mine if p["ok"] == ok]
        shown = part if len(part) <= 160 else sorted(part, key=lambda p: -p["length"])[:160]
        m = Pitch(WIDTH / 2 - 8, L, W).lines()
        for p in shown:
            m.move(p["ax0"], p["ay0"], p["ax1"], p["ay1"], color, 0.6)
        maps.append(m.d)
        titles.append(text(f"{word}: {len(part)}" + (" (longest 160 drawn)" if len(shown) < len(part) else ""), CELL))
    add(Spacer(1, 4))
    add(side_by_side(maps, titles, 2))
    add(text("Lines end with a dot where the ball was received or lost.", SMALL))
    add(text("By type and area", H2))
    kinds = (("Forward", "forward"), ("Sideways", "sideways"), ("Backward", "back"), ("Long (25 m or more)", "long"), ("Short", "short"),
             ("From our own third", "own_third"), ("From the middle third", "middle"), ("From the final third", "final_third"))
    def pct(ok, total):
        return f"{100 * ok / total:.0f}%" if total else "–"
    add(table(["Passes", "Played", "Successful", "Unsuccessful", "Success rate"],
              [[n, s[k]["total"], s[k]["ok"], s[k]["total"] - s[k]["ok"], pct(s[k]["ok"], s[k]["total"])] for n, k in kinds],
              [.36, .16, .16, .16, .16], range(1, 5)))
    add(text("By player", H2))
    passers = sorted((p for p in r["players"] if p["team"] == 0 and p["passes"]), key=lambda p: -p["passes"])[:18]
    add(table(["Player", "Played", "Successful", "Unsuccessful", "Success rate", "Good forward passes", "Received"],
              [[fit(p["label"], 26), p["passes"], p["passes_ok"], p["passes"] - p["passes_ok"], pct(p["passes_ok"], p["passes"]), p["forward"], p["received"]] for p in passers],
              [.28, .1, .12, .13, .13, .14, .1], range(1, 7)))

    # ---------- defence ----------
    add(PageBreak())
    add(text("Defending", H1))
    add(text("Measured while the opponent had the ball. Limits sit just beyond what professional teams showed; youth and amateur teams will often be over them.", SMALL))
    add(Spacer(1, 4))
    add(table(["Check", "Measured", "Aim for under", "Result"],
              [[c["title"], f"{c['value']:g} {c['unit']}" if c["value"] is not None else "–", f"{c['limit']:g} {c['unit']}", badge(c["state"])] for c in r["checks"]],
              [.46, .16, .16, .22], (1, 2)))
    weak = [w for w in r["weaknesses"] if w["area"] == "defence"]
    add(text("Defensive weaknesses", H2))
    if not weak:
        add(text("There was not enough footage of the team defending to judge this.") if blind else text("No defensive weakness was clear enough to report from this footage."))
    for w in weak:
        add(KeepTogether([Paragraph(f"<b>{escape(w['title'])}</b> · {w['severity']} priority", P),
                          text(f"{w['why']} {w['evidence']}.", SMALL), Spacer(1, 5)]))
    n = sum(r["entries"].values())
    if n:
        m = Pitch(WIDTH * 0.62, L, W)
        for i, lane in enumerate(("left", "centre", "right")):
            v = r["entries"][lane]
            x, y = m.at(0, (i + 1) * W / 3)
            step = 1 + round(5 * v / n)
            m.d.add(Rect(x, y, L / 3 * m.k, W / 3 * m.k, fillColor=HexColor(RAMP[step] if v else "#ffffff"), strokeColor=white, strokeWidth=2))
        m.lines()
        for i, (lane, word) in enumerate((("left", "Our left"), ("centre", "Centre"), ("right", "Our right"))):
            x, y = m.at(L / 3 + 2, (i + 0.5) * W / 3)
            m.d.add(String(x, y - 3, f"{word}: {r['entries'][lane]} of {n}", fontName=BOLD, fontSize=8, fillColor=INK))
        add(KeepTogether([text("Where opponents entered our third", H2), m.d]))

    # ---------- mistakes ----------
    add(PageBreak())
    add(text("Tactical mistakes", H1))
    ms = r["mistakes"]
    if not ms:
        add(text("No clear tactical mistakes were found in this footage."))
    else:
        add(text("The clearest examples of each kind. Times are positions in the video, so you can show them to the players.", SMALL))
        placed = [(i, m) for i, m in enumerate(ms, 1) if m["x"] is not None]
        board = Pitch(WIDTH * 0.7, L, W).lines()
        for i, m in placed:
            board.dot(m["x"], m["y"], NAVY, 6, inside=str(i))
        add(Spacer(1, 4))
        add(board.d)
        add(text("Numbers show where the ball was.", SMALL))
        add(Spacer(1, 6))
        rows = []
        for i, m in enumerate(ms, 1):
            who = f" ({names[m['player']]})" if m["player"] in names else ""
            rows.append([str(i), clock(m["t0"]), Paragraph(f"<b>{escape(m['title'] + who)}</b><br/>{escape(m['detail'])}", CELL), text(m["better"], CELL)])
        add(table(["", "Video time", "What happened", "Better option"], rows, [.05, .11, .47, .37]))
        more = sum(r["mistake_counts"].values()) - len(ms)
        if more > 0:
            add(Spacer(1, 3))
            add(text(f"{more} similar moment{'s are' if more > 1 else ' is'} not listed.", SMALL))

    # ---------- training ----------
    add(PageBreak())
    add(text("Training plan", H1))
    if not r["training"]:
        add(text("No exercises are suggested, because no weakness was clear enough to train for from this footage."))
    for si, session in enumerate(r["training"]):
        if si:
            add(CondPageBreak(90 * mm))
        add(Paragraph(f"{escape(session['title'])} · {session['minutes']} minutes plus warm-up", H2))
        for d in session["drills"]:
            block = [Paragraph(f"<b>{escape(d['name'])}</b>: {escape(d['focus'].lower())}", P),
                     text(f"{d['minutes']} min · {d['players']} players · {d['area']}", SMALL)]
            if d["because"]:
                block.append(text("Answers: " + ", ".join(b.lower() for b in d["because"]), SMALL))
            block += [Spacer(1, 2), text(d["setup"], CELL)]
            block += [text(f"{i}. {x}", CELL) for i, x in enumerate(d["steps"], 1)]
            block += [Paragraph("<b>Coach:</b> " + escape("; ".join(d["points"])) + ".", CELL), Spacer(1, 9)]
            add(KeepTogether(block))

    add(CondPageBreak(60 * mm))
    add(text("How these numbers are made", H2))
    add(text(f"Software found players and the ball in the video five times a second and placed them on a {L:g} × {W:g} m pitch using the points you marked. "
             f"{q['located']}% of the video could be placed on the pitch, the ball was visible in {q['ball']}%, and {q['players']:g} players were in view on average. "
             "Passes are worked out from who was closest when the ball changed direction, so some are missed and some are credited to the wrong player. "
             "The software sees positions, not intentions: use the report to choose what to watch again, and let your own judgement decide.", SMALL))

    out = io.BytesIO()
    title = f"{ours} v {theirs}"
    def page(canvas, doc):
        canvas.saveState()
        if doc.page == 1:
            canvas.setFillColor(NAVY)
            canvas.rect(0, A4[1] - 36 * mm, A4[0], 36 * mm, stroke=0, fill=1)
            canvas.setFillColor(white)
            size = 20
            while pdfmetrics.stringWidth(title, BOLD, size) > WIDTH and size > 9:
                size -= 1
            canvas.setFont(BOLD, size)
            canvas.drawString(18 * mm, A4[1] - 18 * mm, title)
            canvas.setFont(FONT, 9)
            canvas.drawString(18 * mm, A4[1] - 26 * mm, f"Match performance report · {date.fromisoformat(match['played']).strftime('%d %B %Y')}")
        canvas.setFillColor(MUTED)
        canvas.setFont(FONT, 7)
        canvas.drawString(18 * mm, 10 * mm, f"Navo Match Analyst · {fit(title, 70)}" + (" · SAMPLE" if match["sample"] else ""))
        canvas.drawRightString(A4[0] - 18 * mm, 10 * mm, str(doc.page))
        canvas.restoreState()
    doc = BaseDocTemplate(out, pagesize=A4, title=f"{title} – match report", author="Navo Match Analyst", leftMargin=18 * mm, rightMargin=18 * mm,
                          topMargin=16 * mm, bottomMargin=17 * mm)
    doc.addPageTemplates(PageTemplate("page", [Frame(18 * mm, 17 * mm, WIDTH, A4[1] - 33 * mm, 0, 0, 0, 0)], onPage=page))
    doc.build(story)
    return out.getvalue()
