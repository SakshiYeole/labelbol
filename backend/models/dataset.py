"""
Data shapes for the approved-use and banned CSV tables.
"""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Literal

SupportedCrop = Literal["rice", "cotton"]
DoseUnit = Literal["ml", "g"]


@dataclass(frozen=True)
class ParsedIngredientSpec:
    name: str
    normalized_name: str
    strength_percent: float


@dataclass(frozen=True)
class ApprovedUseRow:
    raw_ingredients: str
    ingredients: list[ParsedIngredientSpec]
    formulation: str
    normalized_formulation: str
    crop: SupportedCrop
    pest: str
    normalized_pest: str
    dose_min_per_ha: float
    dose_max_per_ha: float
    dose_unit: DoseUnit
    water_min_l_per_ha: float
    water_max_l_per_ha: float
    waiting_days: float
    source: str


@dataclass(frozen=True)
class BannedRow:
    ingredient: str
    normalized_ingredient: str
    status: str
    note: str
    source: str


@dataclass
class LoadedDataset:
    ready: bool
    error_reason: str | None = None
    approved_rows: list[ApprovedUseRow] = field(default_factory=list)
    banned_rows: list[BannedRow] = field(default_factory=list)
