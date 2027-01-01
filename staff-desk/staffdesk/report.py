"""The employee record as a PDF, and the staff list as a spreadsheet file."""
import csv
import io
import os
from datetime import date
from xml.sax.saxutils import escape

from reportlab.lib.colors import HexColor
from reportlab.lib.pagesizes import A4
from reportlab.lib.styles import ParagraphStyle
from reportlab.lib.units import mm
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

from . import rules

FONT, BOLD = "Helvetica", "Helvetica-Bold"
for _dir in ("/usr/share/fonts/truetype/dejavu", "/usr/share/fonts/dejavu"):
    if os.path.exists(f"{_dir}/DejaVuSans-Bold.ttf"):
        pdfmetrics.registerFont(TTFont("Body", f"{_dir}/DejaVuSans.ttf"))     # covers names in many languages
        pdfmetrics.registerFont(TTFont("Body-Bold", f"{_dir}/DejaVuSans-Bold.ttf"))
        FONT, BOLD = "Body", "Body-Bold"
        break

INK, MUTED, LINE = HexColor("#18203a"), HexColor("#5a6482"), HexColor("#d5dbea")
STATUS = {"expired": ("Expired", HexColor("#b3261e")), "soon": ("Renew soon", HexColor("#8a5a00")), "valid": ("Valid", HexColor("#1b6e3c")),
          "none": ("No expiry", MUTED), "missing": ("Missing", HexColor("#b3261e"))}


def _style(size, color=INK, font=FONT, **kw):
    return ParagraphStyle("s", fontName=font, fontSize=size, leading=size * 1.4, textColor=color, **kw)


TEXT, SMALL, HEAD = _style(9.5), _style(8.5, MUTED), _style(8.5, MUTED, BOLD)
H1, H2 = _style(19, font=BOLD), _style(12, font=BOLD, spaceBefore=14, spaceAfter=5)


def _p(value, style=TEXT):
    return Paragraph(escape(str(value)).replace("\n", "<br/>"), style)


def _short(iso):
    return f"{date.fromisoformat(iso):%d %b %Y}".lstrip("0") if iso else "–"


def record_pdf(business, e):
    on = rules.day(rules.today(business).isoformat())
    out = io.BytesIO()

    def footer(canvas, doc):
        canvas.setFont(FONT, 7.5)
        canvas.setFillColor(MUTED)
        canvas.drawString(18 * mm, 11 * mm, "Confidential: personal information. Share only with people who need it.")
        canvas.drawRightString(A4[0] - 18 * mm, 11 * mm, f"Page {doc.page}")

    pdf = SimpleDocTemplate(out, pagesize=A4, leftMargin=18 * mm, rightMargin=18 * mm, topMargin=16 * mm, bottomMargin=20 * mm,
                            title=f"Employee record: {e['name']}", author=business["name"])
    parts = [_p(f"{business['name']}  |  Employee record, {on}", SMALL), Spacer(1, 6), _p(e["name"], H1)]
    if e["sample"]:
        parts.append(_p("Sample employee. This person is invented.", SMALL))
    parts.append(_p("Details", H2))
    rows = [("Job title", e["job"]), ("Department", e["department"]), ("Contract", rules.CONTRACTS.get(e["contract"], "")),
            ("Started", e["started"] and rules.day(e["started"])), ("Status", "No longer employed" if e["status"] == "left" else "Active"),
            ("Email", e["email"]), ("Phone", e["phone"]), ("Date of birth", e["born"] and rules.day(e["born"])), ("Address", e["address"]),
            ("Emergency contact", e["emergency"]), ("Notes", e["notes"])]
    # Long values are split into rows, because one table row cannot run over a page.
    cells = []
    for label, value in rows:
        for i, line in enumerate((value or "Not recorded").split("\n")):
            cells.append([_p("" if i else label, HEAD), _p(line or " ", TEXT if value else SMALL)])
    details = Table(cells, colWidths=[42 * mm, 127 * mm], splitInRow=1, hAlign="LEFT")
    details.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LEFTPADDING", (0, 0), (-1, -1), 0),
                                 ("TOPPADDING", (0, 0), (-1, -1), 2), ("BOTTOMPADDING", (0, 0), (-1, -1), 2)]))
    parts += [details, _p("Documents", H2)]

    def state(key):
        word, color = STATUS[key]
        return _p(word, _style(9, color, BOLD))
    table = [[_p(h, HEAD) for h in ("Document", "Number", "Issued", "Expires", "Scan", "Status")]]
    for d in e["documents"]:
        table.append([_p(d["title"]), _p(d["number"] or "–"), _p(_short(d["issued"])),
                      _p(_short(d["expires"])), _p("Yes" if d["has_file"] else "No"), state(d["status"])])
    for k in e["missing"]:
        table.append([_p(rules.KINDS[k]), *[_p("–")] * 3, _p("No"), state("missing")])
    if len(table) == 1:
        parts.append(_p("No documents recorded.", SMALL))
    else:
        t = Table(table, colWidths=[46 * mm, 35 * mm, 26 * mm, 26 * mm, 11 * mm, 25 * mm], repeatRows=1, hAlign="LEFT")
        t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "TOP"), ("LINEBELOW", (0, 0), (-1, -1), 0.5, LINE), ("LEFTPADDING", (0, 0), (-1, -1), 0),
                               ("RIGHTPADDING", (0, 0), (-1, -1), 5), ("TOPPADDING", (0, 0), (-1, -1), 5), ("BOTTOMPADDING", (0, 0), (-1, -1), 5)]))
        parts.append(t)
    if not e["missing"] and business["required"]:
        parts += [Spacer(1, 8), _p("Every document that the business requires is on record.", SMALL)]
    pdf.build(parts, onFirstPage=footer, onLaterPages=footer)
    return out.getvalue()


def _safe(v):
    """Stops a spreadsheet from running text such as =CMD() as a formula. Phone numbers keep their +."""
    v = "" if v is None else str(v)
    risky = v[:1] in ("=", "@", "\t", "\r") or (v[:1] in ("+", "-") and not v[1:].replace(" ", "").replace("-", "").replace("(", "").replace(")", "").isdigit())
    return "'" + v if risky else v


def staff_csv(staff):
    """One row per document, so it can be sorted by expiry date. Employees without documents get one row."""
    out = io.StringIO()
    w = csv.writer(out)
    w.writerow(["Employee", "Status", "Job title", "Department", "Email", "Phone", "Started", "Document", "Number", "Issued", "Expires", "Document status", "Missing documents"])
    for e in staff:
        base = [e["name"], "Left" if e["status"] == "left" else "Active", e["job"], e["department"], e["email"], e["phone"], e["started"]]
        missing = ", ".join(rules.KINDS[k] for k in e["missing"])
        for d in e["documents"] or [None]:
            w.writerow(map(_safe, base + ([d["title"], d["number"], d["issued"], d["expires"], STATUS[d["status"]][0]] if d else [""] * 5) + [missing]))
    return "\ufeff" + out.getvalue()        # the mark makes Excel read accents correctly
