"""
Strict CSV loader and validator for approved_uses.csv and banned.csv.
Reads official CIB&RC CSV files from DATA_DIR, parses quoted fields safely,
validates headers and numeric columns, and marks the dataset not-ready if either
file is missing, empty (0 rows), or invalid so the app refuses all doses.
"""

from __future__ import annotations

import csv
import io
import math
import re
from pathlib import Path

from backend.core.logger import log_function_call, log_warn
from backend.models.dataset import (
    ApprovedUseRow,
    BannedRow,
    LoadedDataset,
    ParsedIngredientSpec,
)

APPROVED_HEADERS = [
    "ingredients",
    "formulation",
    "crop",
    "pest",
    "dose_min_per_ha",
    "dose_max_per_ha",
    "dose_unit",
    "water_min_l_per_ha",
    "water_max_l_per_ha",
    "waiting_days",
    "source",
]

BANNED_HEADERS = ["ingredient", "status", "note", "source"]

_INGREDIENT_SPEC_RE = re.compile(r"^(.+?)\s+(\d+(?:\.\d+)?)\s*%$")
_DATASET_CACHE: dict[str, tuple[tuple[int, int, int, int], LoadedDataset]] = {}


def clear_csv_cache() -> None:
    """Clears the in-memory CSV dataset cache."""
    _DATASET_CACHE.clear()


def normalize_token(raw: str) -> str:
    """Normalizes whitespace and case for deterministic string comparisons."""
    return re.sub(r"\s+", " ", raw.strip()).lower()


def parse_csv_records(csv_text: str) -> list[list[str]]:
    """Parses RFC-4180 CSV content into a list of trimmed non-empty row lists."""
    normalized = csv_text.lstrip("\ufeff")
    reader = csv.reader(io.StringIO(normalized), strict=True)
    rows: list[list[str]] = []
    for raw_row in reader:
        trimmed = [cell.strip() for cell in raw_row]
        if any(len(c) > 0 for c in trimmed):
            rows.append(trimmed)
    return rows


def parse_ingredients_cell(cell: str) -> list[ParsedIngredientSpec]:
    """Parses a '+'-separated ingredients cell into canonical sorted ingredient specs."""
    parts = [p.strip() for p in cell.split("+") if p.strip()]
    if not parts:
        raise ValueError("Empty ingredients specification.")

    parsed: list[ParsedIngredientSpec] = []
    for part in parts:
        match = _INGREDIENT_SPEC_RE.match(part)
        if not match:
            raise ValueError(f'Invalid ingredient format "{part}" (expected "<Name> <Percent>%").')
        name = match.group(1).strip()
        strength_percent = float(match.group(2))
        if not name or not math.isfinite(strength_percent) or strength_percent <= 0 or strength_percent > 100:
            raise ValueError(f'Invalid ingredient strength in "{part}".')
        parsed.append(
            ParsedIngredientSpec(
                name=name,
                normalized_name=normalize_token(name),
                strength_percent=strength_percent,
            )
        )

    parsed.sort(key=lambda item: (item.normalized_name, item.strength_percent))
    return parsed


def load_csv_dataset(data_dir: str) -> LoadedDataset:
    """
    Loads and validates approved_uses.csv and banned.csv from data_dir.
    Caches the parsed LoadedDataset in memory keyed by file mtime and size so
    repeated requests avoid disk I/O while edits are picked up automatically.
    """
    resolved_base = Path(data_dir).resolve()
    approved_path = resolved_base / "approved_uses.csv"
    banned_path = resolved_base / "banned.csv"

    if not approved_path.exists() or not banned_path.exists():
        log_warn("One or both CSV data files are missing", {"dataDir": data_dir})
        return LoadedDataset(ready=False, error_reason="Official data files are missing.")

    cache_key = str(resolved_base)
    try:
        approved_stat = approved_path.stat()
        banned_stat = banned_path.stat()
        fingerprint = (
            approved_stat.st_mtime_ns,
            approved_stat.st_size,
            banned_stat.st_mtime_ns,
            banned_stat.st_size,
        )
    except OSError as exc:
        log_warn("Could not stat CSV data files", {"dataDir": data_dir, "message": str(exc)})
        return LoadedDataset(ready=False, error_reason="Official data files are missing.")

    cached = _DATASET_CACHE.get(cache_key)
    if cached is not None and cached[0] == fingerprint:
        return cached[1]

    log_function_call("load_csv_dataset", {"dataDir": data_dir})

    try:
        approved_records = parse_csv_records(approved_path.read_text(encoding="utf-8"))
        banned_records = parse_csv_records(banned_path.read_text(encoding="utf-8"))

        if not approved_records or not banned_records:
            return LoadedDataset(ready=False, error_reason="One or both CSV files have no header row.")

        approved_header = [h.lower() for h in approved_records[0]]
        if approved_header != APPROVED_HEADERS:
            return LoadedDataset(ready=False, error_reason="Invalid column headers in approved_uses.csv.")

        banned_header = [h.lower() for h in banned_records[0]]
        if banned_header != BANNED_HEADERS:
            return LoadedDataset(ready=False, error_reason="Invalid column headers in banned.csv.")

        banned_rows: list[BannedRow] = []
        for idx, row in enumerate(banned_records[1:], start=2):
            if len(row) != len(BANNED_HEADERS):
                raise ValueError(f"banned.csv line {idx}: expected {len(BANNED_HEADERS)} columns.")
            ingredient, status, note, source = row
            if not ingredient or not status or not source:
                raise ValueError(f"banned.csv line {idx}: missing required field.")
            banned_rows.append(
                BannedRow(
                    ingredient=ingredient,
                    normalized_ingredient=normalize_token(ingredient),
                    status=normalize_token(status),
                    note=note,
                    source=source,
                )
            )

        approved_rows: list[ApprovedUseRow] = []
        for idx, row in enumerate(approved_records[1:], start=2):
            if len(row) != len(APPROVED_HEADERS):
                raise ValueError(
                    f"approved_uses.csv line {idx}: expected {len(APPROVED_HEADERS)} columns."
                )
            (
                raw_ingredients,
                formulation,
                raw_crop,
                pest,
                raw_dose_min,
                raw_dose_max,
                raw_dose_unit,
                raw_water_min,
                raw_water_max,
                raw_waiting_days,
                source,
            ) = row

            crop = normalize_token(raw_crop)
            if crop not in ("rice", "cotton"):
                raise ValueError(f'approved_uses.csv line {idx}: unsupported crop "{raw_crop}".')

            dose_unit = normalize_token(raw_dose_unit)
            if dose_unit not in ("ml", "g"):
                raise ValueError(f'approved_uses.csv line {idx}: invalid dose_unit "{raw_dose_unit}".')

            ingredients = parse_ingredients_cell(raw_ingredients)
            normalized_formulation = formulation.strip().upper()
            normalized_pest = normalize_token(pest)
            dose_min = float(raw_dose_min)
            dose_max = float(raw_dose_max)
            water_min = float(raw_water_min)
            water_max = float(raw_water_max)
            waiting_days = float(raw_waiting_days)

            if (
                not normalized_formulation
                or not normalized_pest
                or not source
                or not math.isfinite(dose_min)
                or not math.isfinite(dose_max)
                or dose_min <= 0
                or dose_max < dose_min
                or not math.isfinite(water_min)
                or not math.isfinite(water_max)
                or water_min < 0
                or water_max < water_min
                or (water_min == 0 and water_max > 0)
                or not math.isfinite(waiting_days)
                or waiting_days < 0
            ):
                raise ValueError(f"approved_uses.csv line {idx}: invalid numeric or text values.")

            approved_rows.append(
                ApprovedUseRow(
                    raw_ingredients=raw_ingredients,
                    ingredients=ingredients,
                    formulation=formulation.strip(),
                    normalized_formulation=normalized_formulation,
                    crop=crop,  # type: ignore[arg-type]
                    pest=pest.strip(),
                    normalized_pest=normalized_pest,
                    dose_min_per_ha=dose_min,
                    dose_max_per_ha=dose_max,
                    dose_unit=dose_unit,  # type: ignore[arg-type]
                    water_min_l_per_ha=water_min,
                    water_max_l_per_ha=water_max,
                    waiting_days=waiting_days,
                    source=source,
                )
            )

        if not approved_rows or not banned_rows:
            if not approved_rows and not banned_rows:
                reason = "Both approved_uses.csv and banned.csv are empty."
            elif not approved_rows:
                reason = "approved_uses.csv has no approved rows yet."
            else:
                reason = "banned.csv has no rows yet."
            return LoadedDataset(
                ready=False,
                error_reason=reason,
                approved_rows=approved_rows,
                banned_rows=banned_rows,
            )

        dataset = LoadedDataset(ready=True, approved_rows=approved_rows, banned_rows=banned_rows)
        _DATASET_CACHE[cache_key] = (fingerprint, dataset)
        return dataset
    except Exception as exc:
        log_warn("CSV validation failed", {"dataDir": data_dir, "message": str(exc)})
        return LoadedDataset(ready=False, error_reason=f"Invalid official data file: {exc}")


def list_pests_by_crop(approved_rows: list[ApprovedUseRow]) -> dict[str, list[str]]:
    """Extracts sorted pest names per crop, always ending with 'other / not sure'."""
    rice_set: set[str] = set()
    cotton_set: set[str] = set()
    for row in approved_rows:
        if row.crop == "rice":
            rice_set.add(row.pest)
        elif row.crop == "cotton":
            cotton_set.add(row.pest)

    return {
        "rice": [*sorted(rice_set, key=str.casefold), "other / not sure"],
        "cotton": [*sorted(cotton_set, key=str.casefold), "other / not sure"],
    }
