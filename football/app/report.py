"""The PDF performance report."""
import io
from datetime import date
from pathlib import Path
from xml.sax.saxutils import escape

from reportlab.lib import colors
from reportlab.lib.enums import TA_RIGHT
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import (BaseDocTemplate, CondPageBreak, Flowable, Frame, KeepTogether, PageTemplate, Paragraph,
                                Spacer, Table, TableStyle)

from .pitch import lines

FONTS = Path(__file__).parent / "fonts"
pdfmetrics.registerFont(TTFont("Body", str(FONTS / "DejaVuSans.ttf")))
pdfmetrics.registerFont(TTFont("Bold", str(FONTS / "DejaVuSans-Bold.ttf")))
pdfmetrics.registerFontFamily("Body", normal="Body", bold="Bold", italic="Body", boldItalic="Bold")

INK, GREY, RULE = colors.HexColor("#14213d"), colors.HexColor("#5c677d"), colors.HexColor("#d9dee8")
OWN, OPP, BALL = colors.HexColor("#1f5fd6"), colors.HexColor("#d9480f"), colors.HexColor("#111111")
OK, BAD, TURF = colors.HexColor("#1f5fd6"), colors.HexColor("#d9480f"), colors.HexColor("#eef4ea")
WIDTH = A4[0] - 36 * mm


def style(name, **kw):
    return ParagraphStyle(name, **dict(dict(fontName="Body", fontSize=9.5, leading=14, textColor=INK), **kw))


P = style("p")
SMALL = style("small", fontSize=8, leading=11.5, textColor=GREY)
H1 = style("h1", fontName="Bold", fontSize=22, leading=27)
H2 = style("h2", fontName="Bold", fontSize=14, leading=18, spaceBefore=12, spaceAfter=5)
H3 = style("h3", fontName="Bold", fontSize=10.5, leading=14.5, spaceBefore=2, spaceAfter=1)
CELL, HEAD = style("cell", fontSize=8.5, leading=11), style("head", fontName="Bold", fontSize=8, leading=10.5, textColor=GREY)
NUM, HNUM = style("num", parent=CELL, fontSize=8.5, leading=11, alignment=TA_RIGHT), \
    style("hnum", fontName="Bold", fontSize=8, leading=10.5, textColor=GREY, alignment=TA_RIGHT)


def clock(t):
    return f"{int(t) // 60}:{int(t) % 60:02d}"


class Pitch(Flowable):
    """A pitch with optional players, arrows or heat. We attack left to right."""

    def __init__(self, width, L, W, draw=None):
        super().__init__()
        self.width, self.L, self.W, self.draw_on = width, L, W, draw
        self.k = width / (L + 4)
        self.height = (W + 4) * self.k

    def wrap(self, *_):
        return self.width, self.height

    def xy(self, p):
        return (p[0] + 2) * self.k, (self.W + 2 - p[1]) * self.k

    def draw(self):
        c = self.canv
        c.setFillColor(TURF)
        c.rect(0, 0, self.width, self.height, stroke=0, fill=1)
        c.setStrokeColor(colors.HexColor("#9db391"))
        c.setLineWidth(0.6)
        for poly in lines(self.L, self.W):
            path = c.beginPath()
            path.moveTo(*self.xy(poly[0]))
            for q in poly[1:]:
                path.lineTo(*self.xy(q))
            c.drawPath(path)
        if self.draw_on:
            self.draw_on(c, self)

    def dot(self, p, colour, r=2.4):
        self.canv.setFillColor(colour)
        self.canv.setStrokeColor(colors.white)
        self.canv.setLineWidth(0.5)
        self.canv.circle(*self.xy(p), r, fill=1)

    def cross(self, p, colour, r=2.4):
        x, y = self.xy(p)
        self.canv.setStrokeColor(colour)
        self.canv.setLineWidth(1.3)
        self.canv.line(x - r, y - r, x + r, y + r)
        self.canv.line(x - r, y + r, x + r, y - r)


def table(head, rows, widths, nums=()):
    body = [[Paragraph(h, HNUM if i in nums else HEAD) for i, h in enumerate(head)]]
    body += [[Paragraph(escape(str(v)), NUM if i in nums else CELL) for i, v in enumerate(r)] for r in rows]
    t = Table(body, colWidths=widths, repeatRows=1)
    t.setStyle(TableStyle([("LINEBELOW", (0, 0), (-1, -1), 0.5, RULE), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
                           ("LEFTPADDING", (0, 0), (-1, -1), 3), ("RIGHTPADDING", (0, 0), (-1, -1), 3),
                           ("TOPPADDING", (0, 0), (-1, -1), 3.5), ("BOTTOMPADDING", (0, 0), (-1, -1), 3.5)]))
    return t


def numbers(s, us, them):
    p, q = s["passing"]["own"], s["passing"]["opp"]
    pc = lambda v: "–" if v is None else f"{v}%"
    pos = s["possession"]
    rows = [["Possession", pc(pos["own"]) if pos else "–", pc(pos["opp"]) if pos else "–"],
            ["Successful passes", p["ok"], q["ok"]], ["Unsuccessful passes", p["failed"], q["failed"]],
            ["Pass success", pc(p["rate"]), pc(q["rate"])], ["Forward passes", p["forward"], q["forward"]]]
    return table(["", escape(us), escape(them)], rows, [WIDTH * .46, WIDTH * .27, WIDTH * .27], (1, 2))


def moment_pitch(m, s, width):
    snap = m["snapshot"]

    def draw(c, f):
        mark = snap["mark"]
        if len(mark) >= 2:
            c.setStrokeColor(INK)
            c.setDash(3, 2)
            c.setLineWidth(1.2)
            c.line(*f.xy(mark[0]), *f.xy(mark[1]))
            c.setDash()
        elif mark:
            c.setStrokeColor(INK)
            c.setLineWidth(1.2)
            c.circle(*f.xy(mark[0]), 7, fill=0)
        for q in snap["opp"]:
            f.dot(q, OPP)
        for q in snap["own"]:
            f.dot(q, OWN)
        if snap["ball"]:
            f.dot(snap["ball"], BALL, 1.7)
    return Pitch(width, s["L"], s["W"], draw)


def build(s, info):
    """s = summary.build(...), info = title/team/opponent/match_date. -> PDF bytes"""
    us, them = info["team"], info["opponent"]
    story = [Paragraph(f"{escape(us)} v {escape(them)}", H1),
             Paragraph(" · ".join(escape(x) for x in (info.get("title"), info.get("match_date"),
                                                      f"{s['minutes']:g} minutes analysed") if x), SMALL), Spacer(1, 8)]
    F = s["findings"]
    sure = [f for f in F if f["level"] != "early sign"]
    if F:
        top = " and ".join(escape(f["title"][0].lower() + f["title"][1:]) for f in (sure or F)[:2])
        lead = f"The main thing{'s' if len((sure or F)[:2]) > 1 else ''} to work on: <b>{top}</b>."
    else:
        lead = "No repeated weakness was found in the football that could be judged."
    story.append(Paragraph(lead, style("lead", fontSize=11, leading=16.5)))
    if s["quality"]["short"]:
        story.append(Paragraph("This video is under 10 minutes, so treat every finding as an early sign, not a pattern.", SMALL))
    story += [Spacer(1, 6), numbers(s, us, them)]
    chk = s["passing"]["own"]["to_check"] + s["passing"]["opp"]["to_check"]
    if chk:
        story.append(Paragraph(f"{chk} more possible passes were unclear on the video and are not counted.", SMALL))

    mine = [p for p in s["passes"] if p["team"] == "own" and p["sure"]]
    if mine:
        def draw(c, f):
            for p in sorted(mine, key=lambda p: not p["ok"]):
                a, b = f.xy(p["start"]), f.xy(p["end"])
                c.setStrokeColor(OK if p["ok"] else BAD)
                c.setLineWidth(0.9)
                c.setDash(*(() if p["ok"] else (3, 2)))
                c.line(*a, *b)
                c.setDash()
                f.dot(p["end"], OK, 1.9) if p["ok"] else f.cross(p["end"], BAD, 2.2)
        story.append(KeepTogether([Paragraph("Our passes", H2), Pitch(WIDTH * .8, s["L"], s["W"], draw),
                                   Paragraph("Blue line with dot: successful. Orange dashed line with cross: unsuccessful. "
                                             "We attack from left to right.", SMALL)]))

    for group, title in (("defence", "Defensive weaknesses"), ("mistake", "Tactical mistakes")):
        items = [f for f in F if f["group"] == group]
        story.append(CondPageBreak(75 * mm))
        story.append(Paragraph(title, H2))
        if not items:
            story.append(Paragraph("Nothing repeated often enough to report.", P))
        for f in items:
            m = max(f["moments"], key=lambda m: m["value"])
            text = [Paragraph(escape(f["title"]), H3),
                    Paragraph({"high": "High priority", "medium": "Medium priority", "early sign": "Early sign"}[f["level"]], SMALL),
                    Paragraph(escape(f["saw"]), P), Paragraph(escape(f["why"]), P),
                    Paragraph("<b>Watch at:</b> " + ", ".join(clock(q["t"]) for q in f["moments"]), P)]
            pic = [moment_pitch(m, s, WIDTH * .42), Paragraph(f"Positions at {clock(m['t'])}", SMALL)]
            t = Table([[text, pic]], colWidths=[WIDTH * .56, WIDTH * .44])
            t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (0, 0), 0),
                                   ("BOTTOMPADDING", (0, 0), (-1, -1), 8), ("LINEBELOW", (0, 0), (-1, -1), 0.5, RULE)]))
            story += [t, Spacer(1, 5)]
    if F:
        story.append(Paragraph("Blue: our players. Orange: opponents. Black: ball. We attack from left to right. "
                               "Players off camera are not drawn.", SMALL))

    own = [p for p in s["players"] if p["team"] == "own"]
    named = [p for p in own if p["named"]]
    show = named or own[:16]
    if show:
        rows = [[p["name"], clock(p["seconds"]), f"{p['distance'] / 1000:.2f}", f"{p['distance'] / max(p['seconds'], 1) * 60:.0f}",
                 p["top_kmh"], p["sprints"], f"{p['passes_ok']}/{p['passes']}"] for p in show]
        story += [CondPageBreak(60 * mm), Paragraph("Player movement", H2),
                  table(["Player", "Time tracked", "Distance (km)", "Metres per min", "Top speed (km/h)", "Sprints", "Passes"],
                        rows, [WIDTH * x for x in (.25, .12, .13, .13, .14, .10, .13)], range(1, 7)),
                  Paragraph("Totals cover only the time each player was on camera and tracked. Compare players by metres per minute."
                            + ("" if named else " Name players on the match page to join up their separate pieces."), SMALL), Spacer(1, 6)]
        cells = []
        for p in show[:9]:
            cells.append([Pitch(WIDTH * .31, s["L"], s["W"], _heat(p, s)), Paragraph(escape(p["name"]), CELL)])
        grid = [cells[i:i + 3] + [""] * (3 - len(cells[i:i + 3])) for i in range(0, len(cells), 3)]
        t = Table(grid, colWidths=[WIDTH / 3] * 3)
        t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 6)]))
        story += [CondPageBreak(60 * mm), Paragraph("Where players spent their time", H2), t]

    if s["plan"]:
        titles = {f["key"]: f["title"] for f in F}
        story += [CondPageBreak(80 * mm), Paragraph("Recommended training", H2)]
        for ses in s["plan"]:
            for i, d in enumerate(ses["items"]):
                block = [Paragraph(ses["title"], style("ses", fontName="Bold", fontSize=11.5, leading=16, textColor=OWN))] if i == 0 else []
                block += [Paragraph(escape(d["name"]), H3),
                          Paragraph(escape(f"{d['minutes']} minutes · {d['players']} · {d['area']} · For: {titles[d['finding']].lower()}"), SMALL),
                          Paragraph("<b>Set up.</b> " + escape(d["setup"]), P), Paragraph("<b>Run it.</b> " + escape(d["run"]), P),
                          Paragraph("<b>Coach.</b> " + escape("; ".join(d["points"])) + ".", P),
                          Paragraph("<b>Make it harder.</b> " + escape(d["harder"]), P), Spacer(1, 7)]
                story.append(KeepTogether(block))

    q = s["quality"]
    story.append(KeepTogether([
        Paragraph("How far to trust this report", H2),
        Paragraph(f"The pitch could be followed in {q['pitch']:.0%} of the video and the ball in {q['ball']:.0%} of that. "
                  f"On average {q['players_seen']:g} of our players were visible at once. Anything off camera is left out, not guessed.", P),
        Paragraph("Positions, passes and findings are measured automatically from video and contain errors. Findings use simple "
                  "coaching rules, so check the listed moments before drawing conclusions about a player. Speeds from video are "
                  "approximate and should not be used for medical or fitness decisions.", P)]))

    buf = io.BytesIO()

    def foot(c, d):
        c.saveState()
        c.setFont("Body", 7.5)
        c.setFillColor(GREY)
        c.drawString(18 * mm, 10 * mm, f"Navo Match Analysis · {us} v {them} · made {date.today():%d %b %Y}"[:110])
        c.drawRightString(A4[0] - 18 * mm, 10 * mm, str(d.page))
        c.restoreState()
    doc = BaseDocTemplate(buf, pagesize=A4, title=f"{us} v {them}: performance report", author="Navo Match Analysis",
                          leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=17 * mm)
    doc.addPageTemplates(PageTemplate(frames=[Frame(18 * mm, 17 * mm, WIDTH, A4[1] - 33 * mm, 0, 0, 0, 0)], onPage=foot))
    doc.build(story)
    return buf.getvalue()


def _heat(p, s):
    def draw(c, f):
        h = p["heat"]
        nx, ny = len(h), len(h[0])
        w, ht = s["L"] / nx, s["W"] / ny
        for i in range(nx):
            for j in range(ny):
                if h[i][j] > 0.02:
                    c.setFillColor(OWN)
                    c.setFillAlpha(0.12 + 0.75 * h[i][j] ** 0.6)
                    x, y = f.xy((i * w, (j + 1) * ht))
                    c.rect(x, y, w * f.k, ht * f.k, stroke=0, fill=1)
        c.setFillAlpha(1)
    return draw
