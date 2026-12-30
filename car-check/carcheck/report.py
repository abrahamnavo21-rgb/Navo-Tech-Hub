"""The inspection report as a PDF."""
import io
import os
from xml.sax.saxutils import escape

from PIL import Image, ImageDraw
from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Image as Picture
from reportlab.platypus import KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from . import db, rules

FONT, BOLD = "Helvetica", "Helvetica-Bold"
for _dir in ("/usr/share/fonts/truetype/dejavu", "/usr/share/fonts/dejavu"):
    if os.path.exists(f"{_dir}/DejaVuSans-Bold.ttf"):
        pdfmetrics.registerFont(TTFont("Body", f"{_dir}/DejaVuSans.ttf"))     # covers names in many languages
        pdfmetrics.registerFont(TTFont("Body-Bold", f"{_dir}/DejaVuSans-Bold.ttf"))
        FONT, BOLD = "Body", "Body-Bold"
        break

INK, MUTED, LINE = HexColor("#18203a"), HexColor("#5a6482"), HexColor("#d5dbea")
COLOR = {"danger": "#b3261e", "serious": "#b3261e", "moderate": "#8a5a00", "minor": "#5a6482"}
TONE = {"stop": "#b3261e", "danger": "#b3261e", "mechanic": "#8a5a00", "incomplete": "#5a6482", "price": "#8a5a00", "good": "#1b6e3c"}
LIMITS = ("This report covers what was photographed, answered and entered on the day. It is not a guarantee. Photos cannot show the inside of the engine and gearbox, "
          "hidden crash repairs, or whether a car is stolen or has a loan on it. Have a mechanic look at the car before you pay.")


def _style(size, color=INK, font=FONT, **kw):
    return ParagraphStyle("s", fontName=font, fontSize=size, leading=size * 1.4, textColor=color, **kw)


TEXT, SMALL, HEAD = _style(9.5), _style(8.5, MUTED), _style(8.5, MUTED, BOLD)
H1, H2 = _style(19, font=BOLD), _style(12, font=BOLD, spaceBefore=14, spaceAfter=5)
WIDTH = A4[0] - 36 * mm


def _p(value, style=TEXT):
    return Paragraph(escape(str(value)).replace("\n", "<br/>"), style)


def _table(rows, widths, head=True):
    t = Table(rows, colWidths=[w * mm for w in widths], repeatRows=int(head), hAlign="LEFT", splitInRow=1)
    t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LINEBELOW", (0, 0), (-1, -1), 0.5, LINE), ("LEFTPADDING", (0, 0), (-1, -1), 0),
                           ("RIGHTPADDING", (0, 0), (-1, -1), 6), ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5)]))
    return t


def _marked(photo, findings):
    """The photo, with a frame around each fault."""
    im = Image.open(io.BytesIO(db.photo_data(photo))).convert("RGB")
    draw = ImageDraw.Draw(im)
    for f in findings:
        if f["box"]:
            draw.rectangle(f["box"], outline="#ff3b30", width=max(4, im.width // 250))
    im.thumbnail((900, 900))
    out = io.BytesIO()
    im.save(out, "JPEG", quality=80)
    w = 80 * mm
    h = w * im.height / im.width
    if h > 80 * mm:
        w, h = w * 80 * mm / h, 80 * mm
    out.seek(0)
    return Picture(out, w, h, hAlign="LEFT")


def build(account, car):
    d, r, out = car["details"], car["result"], io.BytesIO()
    name = " ".join(str(v) for v in (d["year"], d["make"], d["model"]) if v)
    buying = d["purpose"] == "buy"

    def footer(canvas, doc):
        canvas.setFont(FONT, 7.5)
        canvas.setFillColor(MUTED)
        canvas.drawString(18 * mm, 11 * mm, "A help for your decision, not a guarantee. See the last section.")
        canvas.drawRightString(A4[0] - 18 * mm, 11 * mm, f"Page {doc.page}")

    def money(v):
        return f"{v:,} {d['currency']}".strip()

    pdf = SimpleDocTemplate(out, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=20 * mm, title=f"Car inspection: {name}", author=account["name"])
    on = rules.today()
    parts = [_p(f"{account['name']}  |  Car inspection, {on.day} {on:%B %Y}", SMALL), Spacer(1, 6), _p(name, H1)]
    if car["sample"]:
        parts.append(_p("Sample inspection. This car is invented and the pictures are drawings.", SMALL))
    color = HexColor(TONE[r["kind"]])
    score = [_p("Score", _style(8.5, MUTED, alignment=2)), _p(f"{r['score']} / 100" if r["score"] is not None else "Not yet", _style(17, color, BOLD, alignment=2))]
    box = Table([[[_p(r["title"], _style(14, color, BOLD)), _p(r["text"])], score]], colWidths=[WIDTH - 40 * mm, 40 * mm])
    box.setStyle(TableStyle([("BOX", (0, 0), (-1, -1), 1.2, color), ("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 10), ("RIGHTPADDING", (0, 0), (-1, -1), 10),
                             ("TOPPADDING", (0, 0), (-1, -1), 8), ("BOTTOMPADDING", (0, 0), (-1, -1), 10)]))
    parts += [Spacer(1, 10), box]
    read = car["reading"] or {}
    if read.get("summary"):
        parts += [Spacer(1, 10), _p("What the AI saw in the photos", HEAD), _p(read["summary"])]

    facts = [("Mileage", d["mileage"] is not None and f"{d['mileage']:,} {d['unit']}"), ("VIN or chassis number", d["vin"]), ("Number plate", d["plate"]), ("Colour", d["colour"]),
             ("Fuel", rules.FUELS[d["fuel"]]), ("Gearbox", rules.GEARBOXES[d["gearbox"]]), ("Asking price", d["price"] is not None and money(d["price"]))]
    parts += [_p("The car", H2), _table([[_p(k, HEAD), _p(v or "Not given")] for k, v in facts], (50, 124), head=False)]

    if r["todo"]:
        parts += [_p("Not checked yet", H2)] + [_p(f"•  {t['text']}") for t in r["todo"]]
    questions = [f for f in r["flags"] if not f["cleared"]]
    if questions:
        parts += [_p("Does not add up", H2)] + [KeepTogether([_p(f["title"], _style(9.5, HexColor("#b3261e" if f["level"] == "stop" else "#8a5a00"), BOLD)), _p(f["text"]), Spacer(1, 5)]) for f in questions]

    parts.append(_p("Faults", H2))
    if r["items"]:
        priced = buying and r["repairs"]
        rows = [[_p(h, HEAD) for h in ("Fault", "Level") + (("Repair cost",) if priced else ())]]
        for i in r["items"]:
            row = [[_p(i["title"], _style(9.5, font=BOLD))] + ([_p(i["text"], SMALL)] if i["text"] else []), _p(rules.LEVELS[i["level"]], _style(9, HexColor(COLOR[i["level"]]), BOLD))]
            rows.append(row + ([_p(money(i["cost"]) if i["cost"] is not None else "Not known")] if priced else []))
        parts.append(_table(rows, (112, 28, 34) if priced else (144, 30)))
        if priced:
            text = f"Repairs entered: {money(r['repairs'])}."
            if r["after_repairs"] is not None:
                text += f" Asking price less repairs: {money(r['after_repairs'])}."
            if r["unpriced"]:
                text += f" Faults without a price: {r['unpriced']}."
            parts += [Spacer(1, 6), _p(text, _style(9.5, font=BOLD))]
    else:
        parts.append(_p("No faults found." if not r["todo"] else "No faults found so far."))
    if fixed := [f for f in car["findings"] if f["status"] == "fixed"]:
        parts += [_p("Reported as repaired", H2)] + [_p(f"•  {f['part']}: {f['issue']}") for f in fixed]

    # Whoever reads the report must be able to see that a person overruled the AI.
    if wrong := [f for f in car["findings"] if f["status"] == "wrong" and f["source"] == "ai"]:
        parts += [_p("Seen by the AI, judged not to be a fault by the person who made this report", H2)] + [_p(f"•  {f['part']}: {f['issue']}") for f in wrong]

    answered = [(k, v) for k, v in rules.checks_for(d["fuel"]).items()]
    word = {"yes": ("Yes", "#1b6e3c"), "no": ("No", "#b3261e"), None: ("Not checked", "#5a6482")}
    rows = [[_p("Checked by hand", HEAD), _p("Answer", HEAD)]]
    for k, v in answered:
        c = car["checks"].get(k, {})
        text, tone = word[c.get("state")]
        rows.append([[_p(v[1])] + ([_p(c["note"], SMALL)] if c.get("note") else []), _p(text, _style(9, HexColor(tone), BOLD))])
    parts += [_p("Checks", H2), _table(rows, (144, 30))]

    if car["photos"]:
        parts.append(_p("Photos", H2))
        cells = []
        for p in car["photos"]:
            shown = [f for f in car["findings"] if f["photo"] == p["id"] and f["status"] == "open" and f["sure"]]
            by = {"ai": "Inspected by AI", "person": "Inspected by a person"}.get(p["looked"], "Not inspected")
            cells.append([_marked(p, shown), _p(rules.PHOTOS[p["slot"]][0], _style(9, font=BOLD)), _p(f"{by}{'' if p['usable'] or not p['looked'] else '. Not clear enough'}", SMALL)])
        rows = [cells[i:i + 2] + [""] * (2 - len(cells[i:i + 2])) for i in range(0, len(cells), 2)]
        t = Table(rows, colWidths=[WIDTH / 2] * 2, hAlign="LEFT")
        t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0), ("BOTTOMPADDING", (0, 0), (-1, -1), 10)]))
        parts.append(t)
    parts.append(KeepTogether([_p("What this report cannot tell you", H2), _p(LIMITS)]))
    pdf.build(parts, onFirstPage=footer, onLaterPages=footer)
    return out.getvalue()
