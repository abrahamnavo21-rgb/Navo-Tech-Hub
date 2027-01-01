"""What may be saved. The web forms and the assistant's suggestions both go through these checks."""
import re
from datetime import date
from typing import Annotated, Literal
from zoneinfo import available_timezones

from pydantic import AfterValidator, BaseModel, Field, field_validator, model_validator

from . import rules

EMAIL = r"[^@\s,;<>\"]+@[^@\s,;<>\"]+\.[^@\s,;<>\"]+"


def _line(v):
    return " ".join(v.split())


def _email(v):
    v = v.strip().lower()
    if v and not re.fullmatch(EMAIL, v):
        raise ValueError("Enter a valid email address.")
    return v


def _needed(v):
    if not v:
        raise ValueError("Enter a name.")
    return v


def _iso(v):
    v = (v or "").strip()
    if not v:
        return None
    try:
        year = date.fromisoformat(v).year
    except ValueError:
        raise ValueError("Enter the date as year-month-day.") from None
    if not 1900 <= year <= 2200:
        raise ValueError("Check the year in this date.")
    return date.fromisoformat(v).isoformat()


Line = Annotated[str, Field(max_length=120), AfterValidator(_line)]
Name = Annotated[Line, AfterValidator(_needed)]
Long = Annotated[str, Field(max_length=2000), AfterValidator(str.strip)]
Email = Annotated[str, Field(max_length=200), AfterValidator(_email)]
Day = Annotated[str | None, AfterValidator(_iso)]


class Employee(BaseModel):
    name: Name
    email: Email = ""
    phone: Line = ""
    job: Line = ""
    department: Line = ""
    contract: Literal["", *rules.CONTRACTS] = ""
    started: Day = None
    born: Day = None
    address: Long = ""
    emergency: Long = ""
    notes: Long = ""
    status: Literal["active", "left"] = "active"


class Document(BaseModel):
    kind: Literal[*rules.KINDS]
    label: Line = ""
    number: Line = ""
    issued: Day = None
    expires: Day = None
    notes: Long = ""

    @model_validator(mode="after")
    def sensible(self):
        if self.kind == "other" and not self.label:
            raise ValueError("Say what kind of document this is.")
        if self.issued and self.expires and self.expires < self.issued:
            raise ValueError("The expiry date is before the issue date.")
        return self


class Settings(BaseModel):
    name: Name
    timezone: str
    manager_email: Email
    remind_days: list[Annotated[int, Field(ge=1, le=365)]] = Field(min_length=1, max_length=10)
    send_hour: int = Field(ge=0, le=23)
    to_employee: bool
    to_manager: bool
    required: list[Literal[*rules.KINDS]]
    ai: bool

    @field_validator("timezone")
    @classmethod
    def known(cls, v):
        if v not in available_timezones():
            raise ValueError("Choose a time zone from the list.")
        return v

    @field_validator("remind_days")
    @classmethod
    def order(cls, v):
        return sorted(set(v), reverse=True)

    @model_validator(mode="after")
    def reachable(self):
        if self.to_manager and not self.manager_email:
            raise ValueError("Enter the email address that receives the daily summary.")
        return self


class Message(BaseModel):
    subject: Annotated[str, Field(max_length=200), AfterValidator(_line)]
    body: Annotated[str, Field(max_length=5000), AfterValidator(str.strip)]

    @model_validator(mode="after")
    def filled(self):
        if not self.subject or not self.body:
            raise ValueError("Write a subject and a message.")
        return self


def first_error(exc):
    return re.sub(r"^Value error, ", "", exc.errors()[0]["msg"])
