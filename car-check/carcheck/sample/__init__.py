"""An invented car, so that everything can be seen without photos or AI. The pictures are drawings (tools/draw_sample.js)."""
import os

from .. import db, forms, photos, rules

HERE = os.path.dirname(__file__)
PICTURES = {**{k: k for k in ("front", "rear", "left", "right", "engine", "interior", "dashboard", "vin")},
            "tyre_fl": "tyre_worn", "tyre_fr": "tyre", "tyre_rl": "tyre", "tyre_rr": "tyre"}
FINDINGS = [
    ("dashboard", [555, 285, 640, 370], "Dashboard", "The engine warning light is on while the engine runs.", "Have the fault codes read before you pay.", "serious", True),
    ("tyre_fl", [690, 80, 790, 695], "Front left tyre", "The outer edge is worn smooth, the rest is not. The wheels may be out of line.", "Replace the tyre and have the wheels aligned.", "moderate", True),
    ("left", [645, 445, 845, 502], "Rear left door", "Several long scratches through the paint.", "Polish or repaint the door.", "minor", True),
    ("front", [825, 430, 900, 485], "Left headlamp", "A line across the lens that could be a crack or a reflection.", "Feel the lens with a finger. Water inside means it is cracked.", "moderate", False),
]


def add(account):
    year = rules.today().year - 9
    details = forms.Details(purpose="buy", make="Navora", model="Sample 1.6", year=year, fuel="petrol", gearbox="manual", mileage=142000, unit="km", vin="NAV120-0045871",
                            plate="SAMPLE", colour="Silver blue", price=6500, currency="USD", notes="Seller says: one owner, never in a crash.")
    car = db.add_car(account, details.model_dump(), sample=True)
    ids = {}
    for slot, name in PICTURES.items():
        with open(os.path.join(HERE, f"{name}.jpg"), "rb") as f:
            ids[slot] = db.add_photo(car, slot, *photos.prepare(f.read()))
    run = db.start_run(car)
    db.finish_run(car, run, {
        "photos": [{"id": i, "usable": True, "problem": ""} for i in ids.values()],
        "findings": [{"photo": ids[slot], "box": box, "part": part, "issue": issue, "advice": advice, "level": level, "sure": sure} for slot, box, part, issue, advice, level, sure in FINDINGS],
        "reading": {"vin": "NAV120-0045871", "mileage": 142380, "unit": "km", "doubts": [],
                    "summary": "The body is straight and clean, with scratches on one door. The engine warning light is on, and that needs an answer before any money changes hands. One front tyre is worn on its edge.",
                    "questions": ["How long has the engine warning light been on?", "Has a garage read the fault codes?", "When were the tyres last replaced?"], "watch": []}})
    answers = {k: {"state": "yes", "note": ""} for k, v in rules.checks_for("petrol").items() if v[4]}
    answers["suspension"] = {"state": "no", "note": "Knocks at the front left over speed bumps"}
    db.change(car, "checks", lambda v: v.update(answers))
    return car
