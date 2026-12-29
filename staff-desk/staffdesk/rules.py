"""Document kinds, and the date rules that decide when a reminder is due. No AI here."""
from datetime import date, datetime
from zoneinfo import ZoneInfo

KINDS = {
    "national_id": "National ID", "passport": "Passport", "visa": "Visa", "work_permit": "Work permit",
    "residence_permit": "Residence permit", "driving_licence": "Driving licence", "contract": "Employment contract",
    "professional_licence": "Professional licence", "training": "Training certificate", "medical": "Medical certificate",
    "police": "Police clearance", "insurance": "Insurance", "tax": "Tax or social security document", "other": "Other document",
}
CONTRACTS = {"permanent": "Permanent", "fixed": "Fixed term", "part_time": "Part time", "casual": "Casual", "intern": "Intern",
             "contractor": "Contractor"}
REMIND_DAYS = [60, 30, 14, 7, 1]


def today(business):
    return datetime.now(ZoneInfo(business["timezone"])).date()


def days_left(expires, on):
    return (date.fromisoformat(expires) - on).days if expires else None


def status(expires, on, remind_days):
    """expired, soon (the first reminder is due), valid, or none (never expires)."""
    n = days_left(expires, on)
    if n is None:
        return "none"
    return "expired" if n < 0 else "soon" if n <= max(remind_days) else "valid"


def stage(n, remind_days):
    """Which reminder a document with `n` days left has reached, or None if it is too early.

    Each stage is sent once. Using the stage reached, not the exact day, means that a day when the
    server was off, or a document added late, still gets its reminder. After expiry there is one
    reminder a week, four in all.
    """
    if n < 0:
        return -(min((-n - 1) // 7, 3) * 7 + 1)
    if n == 0:
        return 0
    return min((d for d in remind_days if d >= n), default=None)


def day(iso):
    d = date.fromisoformat(iso)
    return f"{d.day} {d:%B} {d.year}"


def title(doc):
    return doc["label"] or KINDS[doc["kind"]]
