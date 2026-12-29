"""Ready-made answers for the assistant when AI is off or cannot be reached."""
import re

from . import rules

HELP = ("I can answer these without AI:\n- Which documents have expired?\n- What expires in the next 30 days?\n- What is missing?\n"
        "- Any employee's name, to see their documents")


def _doc(d):
    if d["status"] == "none":
        return f"{d['title']}: no expiry date"
    return f"{d['title']}: {'expired' if d['status'] == 'expired' else 'expires'} {rules.day(d['expires'])}"


def _list(title, people, pick):
    lines = [f"- {e['name']}: {text}" for e in people for text in pick(e)]
    return f"{title}\n" + "\n".join(lines) if lines else None


def answer(question, staff):
    q = question.lower()
    active = [e for e in staff if e["status"] == "active"]
    words = set(re.findall(r"\w+", q))
    named = [e for e in staff if e["name"].lower() in q] or [e for e in staff if words & {w for w in e["name"].lower().split() if len(w) > 2}]
    if named:
        parts = []
        for e in named[:5]:
            lines = [f"- {_doc(d)}" for d in e["documents"]] + [f"- {rules.KINDS[k]}: missing" for k in e["missing"]]
            parts.append(f"{e['name']}{', ' + e['job'] if e['job'] else ''}\n" + ("\n".join(lines) or "- No documents yet"))
        return "\n\n".join(parts)
    if "missing" in q or "incomplete" in q:
        return _list("Missing documents:", active, lambda e: [", ".join(rules.KINDS[k] for k in e["missing"])] if e["missing"] else []) \
            or "Nothing is missing. Every active employee has the documents you require."
    number = re.search(r"(\d+)\s*(day|week|month)", q)
    if re.search(r"expir|renew|due|soon", q):
        if "expired" in words and not number:
            return _list("Expired documents:", active, lambda e: [_doc(d) for d in e["documents"] if d["status"] == "expired"]) or "No documents have expired."
        days = min(int(number[1]) * {"day": 1, "week": 7, "month": 30}[number[2]], 3650) if number else 60
        return _list(f"Expired, or expiring in the next {days} days:", active,
                     lambda e: [_doc(d) for d in e["documents"] if d["days_left"] is not None and d["days_left"] <= days]) \
            or f"No documents expire in the next {days} days."
    return HELP
