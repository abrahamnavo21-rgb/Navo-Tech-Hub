"""What is inspected, and how the score and the verdict are worked out. No AI here: the same facts always give the same result.

Add your own photos to PHOTOS and your own questions to CHECKS.
"""
import re
from datetime import date

FUELS = {"petrol": "Petrol", "diesel": "Diesel", "hybrid": "Hybrid", "electric": "Electric", "gas": "Gas (LPG or CNG)"}
GEARBOXES = {"manual": "Manual", "automatic": "Automatic"}
# What the AI can write in. The PDF font covers these alphabets.
LANGUAGES = ("English", "Bahasa Indonesia", "Bahasa Melayu", "Čeština", "Dansk", "Deutsch", "Español", "Français", "Hausa", "Italiano", "Kiswahili", "Magyar", "Nederlands", "Norsk", "Polski",
             "Português", "Română", "Suomi", "Svenska", "Tiếng Việt", "Türkçe", "Yorùbá", "Ελληνικά", "Русский", "Українська")
KM = {"km": 1, "miles": 1.609344}

# key: (name, how to take it, must have)
PHOTOS = {
    "front": ("Front", "Stand 3 metres back. Show the whole front, in daylight.", True),
    "rear": ("Rear", "Stand 3 metres back. Show the whole rear.", True),
    "left": ("Left side", "Show the car from bumper to bumper.", True),
    "right": ("Right side", "Show the car from bumper to bumper.", True),
    "engine": ("Engine bay", "Bonnet open, engine off.", True),
    "interior": ("Seats and interior", "From an open front door.", True),
    "dashboard": ("Dashboard", "Engine running, so that only real warning lights stay on. The mileage must be readable.", True),
    "vin": ("VIN or chassis number", "The plate on the car itself, not the papers. Often low on the windscreen or on the door frame.", True),
    "tyre_fl": ("Front left tyre", "Turn the wheel so that the tread shows.", True),
    "tyre_fr": ("Front right tyre", "Turn the wheel so that the tread shows.", True),
    "tyre_rl": ("Rear left tyre", "Show the tread and the side.", True),
    "tyre_rr": ("Rear right tyre", "Show the tread and the side.", True),
    "roof": ("Roof", "Look for dents, hail damage and faded paint.", False),
    "under": ("Under the car", "Hold the phone low. Never go under a car that is on a jack.", False),
    "boot": ("Boot and spare wheel", "Lift the carpet. Look for water and rust.", False),
    "extra": ("Anything else", "A close photo of any damage. You can add several.", False),
}

LEVELS = {"danger": "Dangerous", "serious": "Serious", "moderate": "Moderate", "minor": "Minor"}
POINTS = {"danger": 45, "serious": 22, "moderate": 8, "minor": 2}
MINOR_LIMIT = 15        # small marks alone never make a car look bad

BURNS = ("petrol", "diesel", "hybrid", "gas")
# key: (group, question, what a "no" means, its level, must answer, fuels). "stop" means: do not trade until it is cleared up.
CHECKS = {
    "owner": ("Papers", "Is the seller the registered owner, or allowed in writing to sell?", "The right to sell is not proven", "stop", True, None),
    "papers_vin": ("Papers", "Is the VIN on the papers the same as on the car?", "The VIN on the papers and on the car differ", "stop", True, None),
    "loan": ("Papers", "Have you confirmed that no loan is owed on the car and that it is not reported stolen?", "Not proven free of loans and theft reports", "stop", True, None),
    "service": ("Papers", "Is there a service history?", "No service history", "moderate", False, None),
    "start": ("Engine", "Does it start easily when the engine is cold?", "Hard to start when cold", "serious", True, BURNS),
    "smoke": ("Engine", "Is the exhaust free of blue, black or lasting white smoke?", "Smoke from the exhaust", "serious", True, BURNS),
    "noise": ("Engine", "Does the engine run evenly, without knocking or rattling?", "Uneven running or knocking", "serious", True, BURNS),
    "leaks": ("Engine", "Is the ground dry after it has stood running for ten minutes?", "Leaks under the car", "serious", True, None),
    "oil": ("Engine", "With the engine off: is the oil at the right level and not milky?", "Low or milky engine oil", "serious", False, BURNS),
    "coolant": ("Engine", "With the engine COLD: is the coolant at the right level and free of oil?", "Low or oily coolant", "serious", False, None),
    "battery": ("Battery", "Is the range at full charge, or the battery health report, good for its age?", "Weak main battery", "serious", True, ("electric",)),
    "charging": ("Battery", "Does it charge normally?", "Charging fault", "serious", True, ("electric",)),
    "brakes": ("Test drive", "Does it brake firmly, straight and without noise or shaking?", "Brake fault", "danger", True, None),
    "steering": ("Test drive", "Does it drive straight, with no play or shaking in the steering?", "Steering fault", "danger", True, None),
    "gears": ("Test drive", "Does every gear engage smoothly, reverse included?", "Gearbox or clutch fault", "serious", True, None),
    "suspension": ("Test drive", "Is it quiet and steady over bumps?", "Worn suspension", "moderate", True, None),
    "belts": ("Safety and comfort", "Do all seat belts lock and roll back?", "Seat belt fault", "danger", True, None),
    "lights": ("Safety and comfort", "Do all lights, indicators, wipers and the horn work?", "Lights, wipers or horn not working", "moderate", True, None),
    "aircon": ("Safety and comfort", "Does the air conditioning blow cold?", "Air conditioning not cooling", "moderate", False, None),
    "electrics": ("Safety and comfort", "Do the windows, locks, radio and screen work?", "Electrical items not working", "minor", False, None),
    "keys": ("Safety and comfort", "Are there two working keys?", "Only one key", "minor", False, None),
}

CODE = re.compile(r"\b[PBCU][0-3][0-9A-F]{3}\b")
# Start of the code: (what it is about, level). The longest match wins.
CODES = {
    "P": ("Engine or gearbox", "moderate"), "P03": ("Ignition or misfire", "serious"), "P04": ("Exhaust and emissions", "moderate"),
    "P07": ("Gearbox", "serious"), "P08": ("Gearbox", "serious"), "P0A": ("Hybrid or electric drive", "serious"),
    "P1": ("Engine or gearbox, set by the maker", "moderate"), "P3": ("Engine or gearbox, set by the maker", "moderate"),
    "B": ("Body electronics, which can include airbags", "moderate"), "C": ("Brakes, steering or suspension", "serious"),
    "U": ("Communication between control units", "moderate"),
}


def today():
    return date.today()


def checks_for(fuel):
    return {k: v for k, v in CHECKS.items() if v[5] is None or fuel in v[5]}


def clean_vin(v):
    return re.sub(r"[\s*]", "", v or "").upper()


def _same(v):
    """For comparing two numbers: hyphens do not matter, nor whether someone wrote O for 0 or I for 1."""
    return re.sub(r"[^A-Z0-9]", "", v).replace("O", "0").replace("I", "1")


# ---------- the VIN ----------

_VALUE = {**{str(n): n for n in range(10)}, **dict(zip("ABCDEFGH", range(1, 9))), **dict(zip("JKLMN", range(1, 6))), "P": 7, "R": 9,
          **dict(zip("STUVWXYZ", range(2, 10)))}
_WEIGHT = (8, 7, 6, 5, 4, 3, 2, 10, 0, 9, 8, 7, 6, 5, 4, 3, 2)
_YEARS = "ABCDEFGHJKLMNPRSTVWXY123456789"


def check_digit(vin):
    n = sum(_VALUE[c] * w for c, w in zip(vin, _WEIGHT)) % 11
    return "X" if n == 10 else str(n)


def vin_year(vin):
    """Only for North American cars. A letter in the 7th place means 2010 or later."""
    if vin[9] not in _YEARS:
        return None
    return _YEARS.index(vin[9]) + (2010 if vin[6].isalpha() else 1980)


def vin_flags(vin, year):
    if not vin or len(vin) != 17:           # cars built for Japan, and cars from before 1981, have shorter numbers
        return
    if re.search(r"[^A-HJ-NPR-Z0-9]", vin):
        yield "vin_letters", "check", "This VIN cannot be right", "A VIN never has the letters I, O or Q. Compare it with the car again."
    elif vin[0] in "12345":                 # the check digit and year are only certain on cars made for North America
        if check_digit(vin) != vin[8]:
            yield "vin_digit", "stop", "The VIN fails its built-in test", "There is a typing mistake, or the number was changed. Compare it with the car, letter by letter."
        elif (made := vin_year(vin)) and year and abs(made - year) > 1:
            yield "vin_year", "stop", "The VIN is from another year", f"The VIN says model year {made}, but {year} was entered."


# ---------- the inspection ----------

def flags(car):
    """Things that do not add up. The person can clear one after checking it. It comes back if the facts change."""
    d, read, found = car["details"], car["reading"] or {}, []

    def flag(key, level, title, text):
        found.append({"key": key, "level": level, "title": title, "text": text, "cleared": key in car["cleared"]})

    vin, year = clean_vin(d["vin"]), d["year"]
    for key, *rest in vin_flags(vin, year):
        flag(f"{key}:{vin}:{year}", *rest)
    seen = clean_vin(read.get("vin"))
    if vin and seen and _same(seen) != _same(vin):
        flag(f"vin_photo:{seen}:{vin}", "stop", "The VIN on the car is not the one entered", f"In the photo: {seen}. Entered: {vin}.")
    km = d["mileage"] and d["mileage"] * KM[d["unit"]]
    if km and read.get("mileage"):
        shown = read["mileage"] * KM[read.get("unit") or d["unit"]]
        if abs(shown - km) > max(1000, 0.05 * km):
            flag(f"mileage_photo:{shown:.0f}:{km:.0f}", "stop", "The mileage does not match the dashboard",
                 f"In the photo: {read['mileage']:,} {read.get('unit') or d['unit']}. Entered: {d['mileage']:,} {d['unit']}.")
    age = year and today().year - year
    if km and age and age >= 5 and km / age < 5000:
        flag(f"mileage_low:{year}:{km:.0f}", "check", "Very low mileage for its age",
             f"About {km / age / KM[d['unit']]:,.0f} {d['unit']} a year. It can be true, but the mileage may have been turned back. Ask for service papers that show it.")
    for text in read.get("doubts", []):
        flag(f"doubt:{text}", "check", "The photos raise a question", text)
    for k, v in checks_for(d["fuel"]).items():
        if v[3] == "stop" and car["checks"].get(k, {}).get("state") == "no":
            flag(f"check:{k}", "stop", v[2], car["checks"][k]["note"] or v[1])
    return found


def code_items(text):
    for code in dict.fromkeys(CODE.findall((text or "").upper())):
        about, level = CODES[max((p for p in CODES if code.startswith(p)), key=len)]
        yield {"key": f"code:{code}", "title": f"Fault code {code}", "text": f"{about}. A garage can find the cause.", "level": level, "source": "code"}


def items(car):
    """Every fault that counts: open findings, failed checks and fault codes. Worst first."""
    out = [{"key": f"finding:{f['id']}", "title": f"{f['part']}: {f['issue']}", "text": f["advice"], "level": f["level"], "source": f["source"], "photo": f["photo"]}
           for f in car["findings"] if f["status"] == "open" and f["sure"]]
    for k, v in checks_for(car["details"]["fuel"]).items():
        c = car["checks"].get(k, {})
        if v[3] != "stop" and c.get("state") == "no":
            out.append({"key": f"check:{k}", "title": v[2], "text": c["note"], "level": v[3], "source": "check"})
    out += code_items(car["codes"])
    for i in out:
        i["cost"] = car["costs"].get(i["key"])
    return sorted(out, key=lambda i: list(LEVELS).index(i["level"]))


def todo(car):
    """What is still missing before the car can get a score."""
    out, d = [], car["details"]
    good = {p["slot"] for p in car["photos"] if p["usable"]}
    if absent := [v[0] for k, v in PHOTOS.items() if v[2] and k not in good and not any(p["slot"] == k for p in car["photos"])]:
        out.append({"step": "photos", "text": f"Photos to take: {', '.join(absent)}"})
    if new := [PHOTOS[p["slot"]][0] for p in car["photos"] if p["looked"] is None]:
        out.append({"step": "photos", "text": f"Photos nobody has inspected yet: {', '.join(dict.fromkeys(new))}"})
    if bad := [v[0] for k, v in PHOTOS.items() if v[2] and k not in good and any(p["slot"] == k and p["looked"] and not p["usable"] for p in car["photos"])]:
        out.append({"step": "photos", "text": f"Photos to take again: {', '.join(bad)}"})
    if left := [v for k, v in checks_for(d["fuel"]).items() if v[4] and not car["checks"].get(k, {}).get("state")]:
        out.append({"step": "checks", "text": f"{len(left)} check{'s' if len(left) != 1 else ''} to do by hand: {', '.join(dict.fromkeys(v[0].lower() for v in left))}"})
    if unsure := sum(f["status"] == "open" and not f["sure"] for f in car["findings"]):
        out.append({"step": "result", "text": f"{unsure} finding{'s' if unsure != 1 else ''} the AI was not sure about. Look at the car, then confirm or remove"})
    if absent := [name for name, k in (("year", "year"), ("mileage", "mileage"), ("VIN or chassis number", "vin")) if not d[k]]:
        out.append({"step": "details", "text": f"Details to fill in: {', '.join(absent)}"})
    return out


VERDICTS = {
    "stop": (("Do not buy until this is cleared up", "Something about the papers or identity of this car does not add up. Pay nothing yet."),
             ("Do not sell until this is cleared up", "Something about the papers or identity of this car does not add up. A careful buyer will find it.")),
    "danger": (("Not safe to drive", "Do not buy it as it is. A mechanic must repair and check it first."),
               ("Not safe to drive", "Have it repaired before anyone drives it, test drives included.")),
    "mechanic": (("Have a mechanic check it before you pay", "There are serious faults. Get a repair price, then decide."),
                 ("Repair it first, or tell the buyer in writing", "There are serious faults. Get a repair price, then decide whether to repair or to lower your price.")),
    "incomplete": (("Not enough has been checked yet", "Finish the list below before you decide."),
                   ("Not enough has been checked yet", "Finish the list below before you show this report to a buyer.")),
    "price": (("Worth buying at the right price", "The faults found can be repaired. Take their cost off the price."),
              ("Ready to sell, with faults to mention", "The faults found can be repaired. Repair them, or tell the buyer and set a fair price.")),
    "good": (("In good condition", "This inspection found nothing that should stop you."),
             ("Ready to sell", "This inspection found nothing that should worry a buyer.")),
}


def result(car):
    its, fl, missing = items(car), flags(car), todo(car)
    levels = {i["level"] for i in its}
    open_flags = [f for f in fl if not f["cleared"]]
    if any(f["level"] == "stop" for f in open_flags):
        kind = "stop"
    elif "danger" in levels:
        kind = "danger"
    elif "serious" in levels:
        kind = "mechanic"
    elif missing:
        kind = "incomplete"
    elif "moderate" in levels or open_flags:
        kind = "price"
    else:
        kind = "good"
    title, text = VERDICTS[kind][car["details"]["purpose"] == "sell"]
    if kind == "price" and "moderate" not in levels:
        text = "No faults that matter were found, but a question is still open. See below."
    lost = sum(POINTS[i["level"]] for i in its if i["level"] != "minor") + min(MINOR_LIMIT, sum(POINTS["minor"] for i in its if i["level"] == "minor"))
    costs = [i["cost"] for i in its if i["cost"] is not None]
    price = car["details"]["price"]
    return {"kind": kind, "title": title, "text": text, "score": None if missing else max(0, 100 - lost), "items": its, "flags": fl, "todo": missing,
            "repairs": sum(costs), "unpriced": len(its) - len(costs), "after_repairs": max(0, price - sum(costs)) if price and costs else None}
