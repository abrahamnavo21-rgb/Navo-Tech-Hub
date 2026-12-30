"""What may be saved."""
import re
from datetime import date
from typing import Annotated, Literal

from pydantic import AfterValidator, BaseModel, Field, field_validator

from . import rules


def _line(v):
    return " ".join(v.split())


def _email(v):
    v = v.strip().lower()
    if not re.fullmatch(r"[^@\s,;<>\"]+@[^@\s,;<>\"]+\.[^@\s,;<>\"]+", v):
        raise ValueError("Enter a valid email address.")
    return v


def _needed(v):
    if not v:
        raise ValueError("Fill in this field.")
    return v


Line = Annotated[str, Field(max_length=120), AfterValidator(_line)]
Needed = Annotated[Line, AfterValidator(_needed)]
Long = Annotated[str, Field(max_length=3000), AfterValidator(str.strip)]
Email = Annotated[str, Field(max_length=200), AfterValidator(_email)]
Money = Annotated[int, Field(ge=0, le=10 ** 12)]
Level = Literal[*rules.LEVELS]


class Details(BaseModel):
    purpose: Literal["buy", "sell"]
    make: Needed
    model: Needed
    year: int | None = None
    fuel: Literal[*rules.FUELS] = "petrol"
    gearbox: Literal[*rules.GEARBOXES] = "manual"
    mileage: Annotated[int, Field(ge=0, le=3_000_000)] | None = None
    unit: Literal[*rules.KM] = "km"
    vin: Annotated[str, Field(max_length=40), AfterValidator(rules.clean_vin)] = ""
    plate: Line = ""
    colour: Line = ""
    price: Money | None = None
    currency: Annotated[str, Field(max_length=8), AfterValidator(_line)] = "USD"
    notes: Long = ""

    @field_validator("year")
    @classmethod
    def real(cls, v):
        if v is not None and not 1900 <= v <= date.today().year + 1:
            raise ValueError("Check the year.")
        return v


class Check(BaseModel):
    state: Literal["yes", "no"] | None = None
    note: Annotated[str, Field(max_length=500), AfterValidator(_line)] = ""


class Finding(BaseModel):
    part: Needed
    issue: Annotated[str, Field(max_length=500), AfterValidator(_line), AfterValidator(_needed)]
    advice: Annotated[str, Field(max_length=500), AfterValidator(_line)] = ""
    level: Level
    photo: int | None = None


class Judge(BaseModel):
    """What a person decides about a finding."""
    level: Level | None = None
    status: Literal["open", "wrong", "fixed"] | None = None
    sure: Literal[True] | None = None


class Settings(BaseModel):
    name: Needed
    ai: bool
    language: Literal[*rules.LANGUAGES] = "English"
