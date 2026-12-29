"""Invented employees, to try the app with. Nothing is ever sent to them."""
from datetime import timedelta

from . import db, forms, rules

PEOPLE = [
    ("Grace Mensah", "Shop manager", "Sales", "permanent", 900, [("national_id", 1400), ("contract", None), ("driving_licence", 26)]),
    ("Samuel Okoro", "Delivery driver", "Transport", "fixed", 400, [("national_id", 800), ("contract", 45), ("driving_licence", -9), ("medical", 12)]),
    ("Leïla Haddad", "Accountant", "Office", "permanent", 1300, [("passport", 510), ("work_permit", 58), ("contract", None)]),
    ("Peter Kollie", "Technician", "Service", "part_time", 150, [("national_id", 300), ("training", 6)]),
    ("Maria Santos", "Cook", "Kitchen", "casual", 60, [("medical", 210)]),
]


def add(b):
    on = rules.today(b)
    for i, (name, job, department, contract, worked, docs) in enumerate(PEOPLE, 1):
        first = name.split()[0].lower().replace("ï", "i")
        eid = db.add_employee(b["id"], forms.Employee(name=name, job=job, department=department, contract=contract, email=f"{first}@example.com",
                                                      phone=f"+1 555 010 {i:04}", started=(on - timedelta(worked)).isoformat()).model_dump(), sample=True)
        for kind, left in docs:
            expires = on + timedelta(left) if left is not None else None
            issued = on - timedelta(worked) if kind == "contract" else (expires or on) - timedelta(1826)
            db.add_document(eid, forms.Document(kind=kind, number=f"SAMPLE-{eid}{kind[:2].upper()}", issued=issued.isoformat(),
                                                expires=expires and expires.isoformat()).model_dump())
