"""
Deterministic safety gate and approved-table matcher for LabelBol.
Enforces the non-negotiable verification order:
0. Official CSV files must both be valid and non-empty.
1. Whole-word banned / refused / restricted ingredient check.
2. Label must be a readable pesticide label AND every extracted ingredient name
   and numeric strength must literally appear in the printed composition_text.
3. Exact match of ingredients, strengths, formulation, crop, and pest in approved_uses.csv.
"""

from __future__ import annotations

import math
import re
from dataclasses import dataclass
from typing import Any

from backend.core.logger import log_function_call
from backend.models.dataset import ApprovedUseRow, BannedRow, LoadedDataset
from backend.services.csv_loader import normalize_token

_NUMBER_RE = re.compile(r"\d+(?:\.\d+)?")
_PAREN_ALIAS_RE = re.compile(r"\(([^)]+)\)")

# Explicit spelling equivalents found across Indian CIB&RC PDFs and bottle labels
_SPELLING_EQUIVALENTS: tuple[tuple[str, str], ...] = (
    ("chlorpyriphos", "chlorpyrifos"),
    ("dichlorovos", "dichlorvos"),
    ("dicohlro", "dichloro"),
    ("sulphate", "sulfate"),
    ("sulphamate", "sulfamate"),
    ("nicotin sulfate", "nicotine sulfate"),
)


def _canonicalize_chemical_spelling(token: str) -> str:
    """Applies narrow, verified CIB&RC chemical spelling normalizations."""
    result = normalize_token(token)
    for src, dst in _SPELLING_EQUIVALENTS:
        result = result.replace(src, dst)
    return result


def _expand_banned_terms(banned_name: str) -> list[str]:
    """
    Expands a banned.csv entry into searchable whole-word terms, handling slash
    alternatives (e.g. 'Thiodemeton / Disulfoton') and parenthetical chemical
    aliases (e.g. 'Lindane (Gamma-HCH)', 'Dicohlro Diphenyl Trichloroethane (DDT)').
    """
    terms: list[str] = []
    seen: set[str] = set()

    def _add(raw_term: str) -> None:
        cleaned = normalize_token(raw_term).strip("() ")
        if len(cleaned) >= 3 and cleaned not in seen:
            seen.add(cleaned)
            terms.append(cleaned)

    _add(banned_name)
    for alias in _PAREN_ALIAS_RE.findall(banned_name):
        _add(alias)
    without_parens = _PAREN_ALIAS_RE.sub(" ", banned_name)
    _add(without_parens)
    if "/" in without_parens:
        for part in without_parens.split("/"):
            _add(part)
    return terms


def _whole_word_match(haystack: str, needle: str) -> bool:
    if not haystack or not needle:
        return False
    pattern = re.compile(rf"(?<![a-z0-9]){re.escape(needle)}(?![a-z0-9])", re.IGNORECASE)
    return bool(pattern.search(haystack))


@dataclass(frozen=True)
class SafetyCheckOutcome:
    approved: bool
    matched_row: ApprovedUseRow | None = None
    reason_code: str | None = None
    reason_detail: str | None = None
    matched_banned_row: BannedRow | None = None


def contains_whole_word_ingredient(candidate_ingredient_name: str, banned_name: str) -> bool:
    """
    Checks whether banned_name (or any slash/parenthetical alias or verified
    spelling variant such as Chlorpyrifos/Chlorpyriphos) appears as a whole word
    or whole-word phrase inside candidate_ingredient_name, case-insensitively.
    Example: "Phorate" does NOT match "Acephate", while "Chlorpyrifos" matches
    "Chlorpyriphos" and "DDT" matches "Dicohlro Diphenyl Trichloroethane (DDT)".
    """
    norm_candidate = normalize_token(candidate_ingredient_name)
    canon_candidate = _canonicalize_chemical_spelling(candidate_ingredient_name)
    if not norm_candidate or not normalize_token(banned_name):
        return False

    for term in _expand_banned_terms(banned_name):
        if _whole_word_match(norm_candidate, term):
            return True
        canon_term = _canonicalize_chemical_spelling(term)
        if _whole_word_match(canon_candidate, canon_term):
            return True
    return False


def is_ingredient_present_in_composition_text(
    composition_text: str,
    ingredient_name: str,
    strength_percent: float,
) -> bool:
    """Verifies that an ingredient's name and numeric strength literally appear in composition_text."""
    norm_comp = normalize_token(composition_text)
    norm_name = normalize_token(ingredient_name)
    if (
        not norm_comp
        or not norm_name
        or not isinstance(strength_percent, (int, float))
        or isinstance(strength_percent, bool)
        or not math.isfinite(strength_percent)
        or strength_percent <= 0
    ):
        return False

    if not contains_whole_word_ingredient(norm_comp, norm_name):
        return False

    numeric_matches = _NUMBER_RE.findall(norm_comp)
    return any(abs(float(num_str) - strength_percent) < 1e-6 for num_str in numeric_matches)


def check_safety_and_match(
    *,
    dataset: LoadedDataset,
    reading: dict[str, Any],
    crop: str,
    pest: str,
) -> SafetyCheckOutcome:
    """Runs all deterministic safety checks in strict priority order."""
    raw_ingredients = reading.get("active_ingredients")
    extracted_ingredients = raw_ingredients if isinstance(raw_ingredients, list) else []

    log_function_call(
        "check_safety_and_match",
        {
            "crop": crop,
            "pest": pest,
            "isPesticideLabel": reading.get("is_pesticide_label"),
            "isReadable": reading.get("is_readable"),
            "ingredientCount": len(extracted_ingredients),
            "formulation": reading.get("formulation_code"),
        },
    )

    # 0. If either CSV file is missing, empty, or invalid, refuse everything.
    if not dataset.ready:
        return SafetyCheckOutcome(
            approved=False,
            reason_code="data_unavailable",
            reason_detail=dataset.error_reason or "Official pesticide data tables are not loaded.",
        )

    # 1. Check banned, refused, or restricted ingredients FIRST (whole-word match).
    for extracted in extracted_ingredients:
        if not isinstance(extracted, dict):
            continue
        extracted_name = str(extracted.get("name") or "")
        for banned_row in dataset.banned_rows:
            if contains_whole_word_ingredient(extracted_name, banned_row.ingredient):
                return SafetyCheckOutcome(
                    approved=False,
                    reason_code="banned_ingredient",
                    reason_detail=f"{banned_row.ingredient} is listed as {banned_row.status}.",
                    matched_banned_row=banned_row,
                )

    # 2. Check that the photo is a readable pesticide label and name + strength
    #    are literally present in composition_text.
    if not bool(reading.get("is_pesticide_label")):
        return SafetyCheckOutcome(
            approved=False,
            reason_code="not_pesticide_label",
            reason_detail="The photo does not show a pesticide bottle label.",
        )

    normalized_formulation = str(reading.get("formulation_code") or "").strip().upper()
    composition_text = str(reading.get("composition_text") or "").strip()

    if (
        not bool(reading.get("is_readable"))
        or not composition_text
        or len(extracted_ingredients) == 0
        or not normalized_formulation
    ):
        return SafetyCheckOutcome(
            approved=False,
            reason_code="label_unreadable",
            reason_detail="The composition, strength, or formulation code could not be clearly read from the label.",
        )

    canonical_bottle_ingredients: list[tuple[str, float]] = []
    for item in extracted_ingredients:
        if not isinstance(item, dict):
            return SafetyCheckOutcome(
                approved=False,
                reason_code="composition_mismatch",
                reason_detail="Active ingredient name and percentage could not be verified inside the printed composition text.",
            )
        name = str(item.get("name") or "").strip()
        strength = item.get("strength_percent")
        if (
            not name
            or isinstance(strength, bool)
            or not isinstance(strength, (int, float))
            or not math.isfinite(strength)
            or strength <= 0
            or strength > 100
            or not is_ingredient_present_in_composition_text(composition_text, name, float(strength))
        ):
            return SafetyCheckOutcome(
                approved=False,
                reason_code="composition_mismatch",
                reason_detail="Active ingredient name and percentage could not be verified inside the printed composition text.",
            )
        canonical_bottle_ingredients.append((normalize_token(name), float(strength)))

    # 3. Exact match of ingredients, strengths, formulation, crop, and pest in approved_uses.csv.
    normalized_pest = normalize_token(pest)
    if not normalized_pest or normalized_pest == "other / not sure":
        return SafetyCheckOutcome(
            approved=False,
            reason_code="pest_not_sure",
            reason_detail="Pest was selected as other / not sure.",
        )

    if crop not in ("rice", "cotton"):
        return SafetyCheckOutcome(
            approved=False,
            reason_code="unapproved_use",
            reason_detail=f'Unsupported crop "{crop}".',
        )

    canonical_bottle_ingredients.sort(key=lambda pair: (pair[0], pair[1]))

    matching_rows: list[ApprovedUseRow] = []
    for row in dataset.approved_rows:
        if (
            row.crop != crop
            or row.normalized_pest != normalized_pest
            or row.normalized_formulation != normalized_formulation
            or len(row.ingredients) != len(canonical_bottle_ingredients)
        ):
            continue

        all_match = all(
            row_ing.normalized_name == bottle_name
            and abs(row_ing.strength_percent - bottle_strength) < 1e-6
            for row_ing, (bottle_name, bottle_strength) in zip(
                row.ingredients, canonical_bottle_ingredients
            )
        )
        if all_match:
            matching_rows.append(row)

    if len(matching_rows) != 1:
        return SafetyCheckOutcome(
            approved=False,
            reason_code="unapproved_use",
            reason_detail=(
                "This formulation and strength is not in the approved list for the selected crop and pest."
                if len(matching_rows) == 0
                else "Multiple conflicting entries matched in approved_uses.csv."
            ),
        )

    return SafetyCheckOutcome(approved=True, matched_row=matching_rows[0])
