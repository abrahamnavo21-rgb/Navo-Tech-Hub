from datetime import date

import pytest

from carcheck import forms, rules

GOOD_VIN = "1HGCM82633A004352"       # a published example: Honda, model year 2003


def car(findings=(), checks=None, reading=None, codes="", cleared=(), costs=None, **details):
    d = forms.Details(**{"purpose": "buy", "make": "Honda", "model": "Accord", "year": 2016, "mileage": 150000, "vin": "NZE1610012345", **details}).model_dump()
    done = {k: {"state": "yes", "note": ""} for k in rules.CHECKS}
    return {"details": d, "checks": done | {k: {"state": "no", "note": ""} for k in checks or ()}, "codes": codes, "costs": costs or {}, "cleared": list(cleared), "reading": reading,
            "photos": [{"slot": k, "looked": "ai", "usable": True} for k, v in rules.PHOTOS.items() if v[2]],
            "findings": [{"id": n, "part": "Door", "issue": "Dent", "advice": "", "level": lv, "source": "ai", "photo": 1, "status": "open", "sure": True} for n, lv in enumerate(findings)]}


def test_a_faultless_car_is_good():
    r = rules.result(car())
    assert (r["kind"], r["score"], r["todo"], r["flags"]) == ("good", 100, [], [])


@pytest.mark.parametrize("given, kind, score", [
    ({"findings": ["minor"] * 3}, "good", 94), ({"findings": ["minor"] * 40}, "good", 85), ({"findings": ["moderate"]}, "price", 92),
    ({"findings": ["serious", "moderate"]}, "mechanic", 70), ({"findings": ["danger"]}, "danger", 55), ({"findings": ["danger"] * 5}, "danger", 0),
    ({"checks": ["brakes"]}, "danger", 55), ({"checks": ["papers_vin"]}, "stop", 100), ({"codes": "p0301"}, "mechanic", 78), ({"codes": "P0420"}, "price", 92)])
def test_verdicts(given, kind, score):
    r = rules.result(car(**given))
    assert (r["kind"], r["score"]) == (kind, score)


def test_nothing_is_good_before_everything_is_checked():
    for part in ("photos", "checks", "details", "unsure", "unusable"):
        c = car(findings=["minor"])
        if part == "photos":
            c["photos"].pop()
        elif part == "checks":
            del c["checks"]["brakes"]
        elif part == "details":
            c["details"]["vin"] = ""
        elif part == "unsure":
            c["findings"][0]["sure"] = False
        else:
            c["photos"][0]["usable"] = False
        r = rules.result(c)
        assert r["kind"] == "incomplete" and r["score"] is None and len(r["todo"]) == 1, part


def test_known_dangers_are_shown_even_when_unfinished():
    c = car(findings=["danger"])
    c["photos"].clear()
    assert rules.result(c)["kind"] == "danger"


def test_wrong_repaired_and_unsure_findings_do_not_count():
    c = car(findings=["serious", "serious", "serious"])
    c["findings"][0]["status"], c["findings"][1]["status"], c["findings"][2]["sure"] = "wrong", "fixed", False
    assert rules.items(c) == []


def test_vin():
    keys = lambda vin, year: [k for k, *_ in rules.vin_flags(vin, year)]
    assert keys(GOOD_VIN, 2003) == [] and keys(GOOD_VIN, 2004) == []
    assert keys("1HGCM82633A004353", 2003) == ["vin_digit"]
    assert keys(GOOD_VIN, 2012) == ["vin_year"]
    assert keys("1HGCM82633AO04352", 2003) == ["vin_letters"]
    assert keys("WVWZZZ1JZ3W386752", 2012) == []         # European: no check digit, no certain year
    assert keys("NZE1610012345", 2012) == [] and keys("", None) == []


def test_photo_and_details_are_compared():
    r = rules.result(car(reading={"vin": "NZE161-9999999", "mileage": 210000, "unit": "km", "doubts": ["Two colours"]}, year=date.today().year - 5))
    assert [f["level"] for f in r["flags"]] == ["stop", "stop", "check"] and r["kind"] == "stop"
    same = rules.result(car(reading={"vin": "nze161 0012345", "mileage": 93500, "unit": "miles", "doubts": []}))
    assert same["flags"] == []


def test_a_cleared_question_comes_back_when_the_facts_change():
    reading = {"vin": "NZE1619999999", "mileage": None, "unit": "", "doubts": []}
    key = rules.flags(car(reading=reading))[0]["key"]
    assert rules.result(car(reading=reading, cleared=[key]))["kind"] == "good"
    assert rules.result(car(reading=reading, cleared=[key], vin="NZE1610000000"))["kind"] == "stop"


def test_very_low_mileage():
    r = rules.result(car(year=date.today().year - 15, mileage=30000))
    assert r["kind"] == "price" and "question" in r["text"]


def test_electric_cars_get_their_own_checks():
    ev, petrol = rules.checks_for("electric"), rules.checks_for("petrol")
    assert "battery" in ev and "smoke" not in ev and "battery" not in petrol and "smoke" in petrol
    assert rules.items(car(checks=["smoke"], fuel="electric")) == []


def test_price_after_repairs():
    r = rules.result(car(findings=["moderate", "moderate"], costs={"finding:0": 300, "finding:9": 999}, price=1000))
    assert (r["repairs"], r["after_repairs"], r["unpriced"]) == (300, 700, 1)
    assert rules.result(car(findings=["moderate"], costs={"finding:0": 3000}, price=1000))["after_repairs"] == 0
