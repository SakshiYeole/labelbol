"""
Extracts official CIB&RC tables from PDFs in data/files/ into:
- data/banned.csv
- data/approved_uses.csv

Never invents dose, water, waiting-period, or banned data: any row whose
numbers or formulation cannot be parsed unambiguously from the PDF is skipped
and reported in the summary.
"""

from __future__ import annotations

import csv
import re
from pathlib import Path

import pdfplumber

from backend.services.csv_loader import (
    APPROVED_HEADERS,
    BANNED_HEADERS,
    load_csv_dataset,
    normalize_token,
    parse_ingredients_cell,
)

FILES_DIR = Path("data/files")
BANNED_PDF = FILES_DIR / "list_of_pesticides_which_are_banned_refused_registration_and_restricted_in_use (31.10.26).pdf"
MUP_PDFS = [
    ("CIB&RC MUP Insecticides (30.09.2026)", FILES_DIR / "MUP (insecticide)  30.09.2026.pdf"),
    ("CIB&RC MUP Fungicides (30.09.2026)", FILES_DIR / "Fungicide MUP  as on 30.09.2026.pdf"),
    ("CIB&RC MUP Herbicides (30.09.2026)", FILES_DIR / "4. Herbicides MUP as on 30.09.2026.pdf"),
]

LIQUID_FORMULATIONS = {"SL", "EC", "SC", "EW", "OD", "SE", "CS", "ME", "ZC", "FS", "UL", "AS", "AL", "DC"}
SOLID_FORMULATIONS = {"SP", "WP", "WG", "WDG", "GR", "CG", "SG", "DP", "DF", "DS", "WS", "TB", "RB", "DF", "G"}
KNOWN_FORMULATIONS = LIQUID_FORMULATIONS | SOLID_FORMULATIONS

_FORMULATION_RE = re.compile(
    r"\b(" + "|".join(sorted(KNOWN_FORMULATIONS, key=len, reverse=True)) + r")\b",
    re.IGNORECASE,
)
_NUM_RANGE_RE = re.compile(r"(\d+(?:\.\d+)?)\s*(?:[-–—to]+\s*(\d+(?:\.\d+)?))?", re.IGNORECASE)
_WAIT_NUM_RE = re.compile(r"(\d+(?:\.\d+)?)")
_PCT_TOKEN_RE = re.compile(r"(\d+(?:\.\d+)?)\s*%")


def _clean_text(raw: str | None) -> str:
    if not raw:
        return ""
    return re.sub(r"\s+", " ", raw.replace("\n", " ")).strip()


def extract_banned_csv(out_path: Path) -> int:
    """Extracts banned, withdrawn, refused, and restricted pesticides from the official PDF."""
    source_name = "CIB&RC Banned/Refused/Restricted List (31.10.2026)"
    entries: dict[str, tuple[str, str, str, str]] = {}
    severity = {"banned": 4, "refused": 3, "withdrawn": 2, "restricted": 1}

    def add_entry(ingredient: str, status: str, note: str) -> None:
        clean_ing = re.sub(r"\s+", " ", ingredient).strip(" .;-–—")
        if not clean_ing or len(clean_ing) < 2:
            return
        norm = normalize_token(clean_ing)
        existing = entries.get(norm)
        if existing is None or severity[status] > severity[existing[1]]:
            entries[norm] = (clean_ing, status, note.strip() or status.capitalize(), source_name)

    with pdfplumber.open(BANNED_PDF) as pdf:
        # Pages 1-3: numbered lists (I.A banned, I.B export-only banned, I.C withdrawn, II refused)
        section = "banned"
        for page_idx in range(min(3, len(pdf.pages))):
            text = pdf.pages[page_idx].extract_text() or ""
            # Join wrapped lines that don't start with a number or section header
            lines = [ln.strip() for ln in text.splitlines() if ln.strip()]
            merged: list[str] = []
            for ln in lines:
                low = ln.lower()
                if re.match(r"^[A-C]\.$", ln):
                    continue
                if (
                    "banned for manufacture, import and use" in low
                    or "banned for use but continued" in low
                    or "pesticides withdrawn" in low
                    or "pesticides refused registration" in low
                    or "pesticides restricted for use" in low
                    or re.match(r"^\d+[\.\s]", ln)
                ):
                    merged.append(ln)
                elif merged:
                    merged[-1] = merged[-1] + " " + ln

            for ln in merged:
                low = ln.lower()
                if "banned for manufacture, import and use" in low:
                    section = "banned"
                    continue
                if "banned for use but continued" in low:
                    section = "banned"
                    continue
                if "pesticides withdrawn" in low:
                    section = "withdrawn"
                    continue
                if "pesticides refused registration" in low:
                    section = "refused"
                    continue
                if "pesticides restricted for use" in low:
                    section = "restricted"
                    continue

                m = re.match(r"^\d+\.?\s+(.+)$", ln)
                if not m:
                    continue
                body = m.group(1).strip()
                # Split off trailing S.O. / Supreme Court parenthetical note (handles nested "(E)")
                note_match = re.search(r"\((.*(?:S\.O|Supreme Court|banned for|dated).*)\)\*?$", body, re.IGNORECASE)
                if note_match:
                    ing_part = body[: note_match.start()].strip()
                    note_part = note_match.group(1).strip()
                else:
                    ing_part = body
                    note_part = (
                        "Banned for manufacture, import and use"
                        if section == "banned"
                        else ("Refused registration" if section == "refused" else "Withdrawn")
                    )
                # Strip formulation suffix like "80% Powder" if present
                ing_part = re.sub(r"\s+\d+(?:\.\d+)?\s*%.*$", "", ing_part).strip()
                add_entry(ing_part, section, note_part)

        # Pages 4+: Section III Restricted table
        for page_idx in range(3, len(pdf.pages)):
            for table in pdf.pages[page_idx].extract_tables() or []:
                for row in table:
                    if not row or len(row) < 2:
                        continue
                    col0 = _clean_text(row[0])
                    col1 = _clean_text(row[1])
                    col2 = _clean_text(row[2]) if len(row) > 2 else ""
                    if not col0 or not re.match(r"^\d+\.?$", col0):
                        continue
                    if not col1 or col1.lower().startswith("name of"):
                        continue
                    add_entry(col1, "restricted", col2[:200] or "Restricted in use")

    rows_sorted = sorted(entries.values(), key=lambda r: (r[1], r[0].lower()))
    with out_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(BANNED_HEADERS)
        writer.writerows(rows_sorted)

    return len(rows_sorted)


def _parse_product_header(header_text: str) -> tuple[str, str] | None:
    """
    Parses a product header like 'Buprofezin 25% SC', 'Acephate 50% + Imidacloprid 1.8% SP',
    or 'Acequinocyl 15% w/v SC' into (ingredients_cell, formulation_code).
    """
    text = _clean_text(header_text)
    if not text or "%" not in text:
        return None

    # Remove w/w, w/v, a.i., min., etc.
    cleaned = re.sub(r"\b(?:w/w|w/v|v/v|a\.?i\.?|min\.?)\b", "", text, flags=re.IGNORECASE)
    cleaned = re.sub(r"\([^)]*\)", "", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()

    # Find formulation code near the end
    form_matches = list(_FORMULATION_RE.finditer(cleaned))
    if not form_matches:
        return None
    form_match = form_matches[-1]
    formulation = form_match.group(1).upper()
    if formulation == "G":
        formulation = "GR"

    # Ingredients portion is everything before the formulation code
    ing_raw = cleaned[: form_match.start()].strip(" -–—,")
    if not ing_raw or "%" not in ing_raw:
        return None

    # Split combinations on '+'
    parts = [p.strip() for p in ing_raw.split("+") if p.strip()]
    formatted_parts: list[str] = []
    for part in parts:
        # Remove any intermediate formulation code inside combination part
        part_clean = re.sub(r"\s+", " ", part).strip()
        pct_match = _PCT_TOKEN_RE.search(part_clean)
        if not pct_match:
            return None
        name = part_clean[: pct_match.start()].strip(" -–—,")
        # Normalize leading zeros like "01.90" -> "1.9"
        pct_val = float(pct_match.group(1))
        if not name or pct_val <= 0 or pct_val > 100:
            return None
        pct_str = f"{pct_val:g}"
        formatted_parts.append(f"{name} {pct_str}%")

    ingredients_cell = " + ".join(formatted_parts)
    try:
        parse_ingredients_cell(ingredients_cell)
    except ValueError:
        return None
    return ingredients_cell, formulation


def _parse_crop(raw_crop: str) -> str | None:
    low = normalize_token(raw_crop)
    if not low:
        return None
    if re.search(r"\b(?:rice|paddy)\b", low):
        return "rice"
    if re.search(r"\bcotton\b", low):
        return "cotton"
    return None


def _parse_dose(raw_dose: str, formulation: str) -> tuple[float, float, str] | None:
    text = _clean_text(raw_dose)
    if not text:
        return None
    # Skip per-litre / percentage / per-kg-seed rates that are not per-hectare formulation doses
    if re.search(r"(?:%|/l\b|per\s*lit|/kg|/tree|/plant|/sqm|seed)", text, re.IGNORECASE):
        return None

    low = text.lower()
    if "ml" in low or "lit" in low:
        unit = "ml"
    elif "gm" in low or "gram" in low or re.search(r"\d\s*g\b", low) or "kg" in low:
        unit = "g"
    elif formulation in LIQUID_FORMULATIONS:
        unit = "ml"
    elif formulation in SOLID_FORMULATIONS:
        unit = "g"
    else:
        return None

    m = _NUM_RANGE_RE.search(text.replace(",", ""))
    if not m:
        return None
    v_min = float(m.group(1))
    v_max = float(m.group(2)) if m.group(2) else v_min

    # Convert kg -> g or L -> ml if explicitly stated
    if "kg" in low:
        v_min *= 1000.0
        v_max *= 1000.0
        unit = "g"
    elif re.search(r"\b(?:l|lit|liter|litre|liters|litres)\b", low) and "ml" not in low:
        v_min *= 1000.0
        v_max *= 1000.0
        unit = "ml"

    if v_min <= 0 or v_max < v_min:
        return None
    return round(v_min, 3), round(v_max, 3), unit


def _parse_water(raw_water: str, formulation: str) -> tuple[float, float] | None:
    text = _clean_text(raw_water)
    low = text.lower()
    if not text or low in ("-", "--", "na", "n/a", "nil", "none", "not applicable"):
        if formulation in ("GR", "CG", "DP", "DS"):
            return 0.0, 0.0
        return None
    if re.search(r"(?:/tree|/plant|seed)", low):
        return None
    m = _NUM_RANGE_RE.search(text.replace(",", ""))
    if not m:
        if formulation in ("GR", "CG", "DP", "DS"):
            return 0.0, 0.0
        return None
    w_min = float(m.group(1))
    w_max = float(m.group(2)) if m.group(2) else w_min
    if w_min < 0 or w_max < w_min or (w_min == 0 and w_max > 0):
        return None
    return round(w_min, 3), round(w_max, 3)


def _parse_waiting_days(raw_wait: str) -> float | None:
    text = _clean_text(raw_wait)
    if not text:
        return None
    m = _WAIT_NUM_RE.search(text)
    if not m:
        return None
    val = float(m.group(1))
    return val if 0 <= val <= 180 else None


def extract_approved_uses_csv(out_path: Path) -> tuple[int, int]:
    """Extracts Rice and Cotton approved uses from MUP PDFs into data/approved_uses.csv."""
    # Keyed by (canonical_ingredients, formulation, crop, normalized_pest) to prevent duplicate conflicts
    deduped: dict[tuple[str, str, str, str], list[str | float]] = {}
    skipped = 0

    for source_label, pdf_path in MUP_PDFS:
        if not pdf_path.exists():
            continue
        with pdfplumber.open(pdf_path) as pdf:
            current_product: tuple[str, str] | None = None
            current_crop: str | None = None

            for page_num, page in enumerate(pdf.pages, start=1):
                for table in page.extract_tables() or []:
                    for row in table:
                        if not row or len(row) < 6:
                            continue
                        c0 = _clean_text(row[0])
                        c1 = _clean_text(row[1])
                        c3 = _clean_text(row[-3])
                        c4 = _clean_text(row[-2])
                        c5 = _clean_text(row[-1])

                        # Skip table header rows
                        if c0.lower() in ("crop", "agricultural use") or c1.lower().startswith("common name"):
                            continue

                        # Product header row: col 0 has text with '%', remaining cols empty
                        if c0 and not c1 and not c3 and not c4 and not c5:
                            parsed_prod = _parse_product_header(c0)
                            if parsed_prod is not None:
                                current_product = parsed_prod
                                current_crop = None
                            continue

                        if current_product is None:
                            continue

                        # Track crop (carried down across merged cells)
                        if c0:
                            current_crop = _parse_crop(c0)
                        if current_crop not in ("rice", "cotton"):
                            continue

                        if not c1:
                            continue

                        ingredients_cell, formulation = current_product
                        dose_parsed = _parse_dose(c3, formulation)
                        water_parsed = _parse_water(c4, formulation)
                        wait_days = _parse_waiting_days(c5)

                        if dose_parsed is None or water_parsed is None or wait_days is None:
                            skipped += 1
                            continue

                        dose_min, dose_max, dose_unit = dose_parsed
                        water_min, water_max = water_parsed

                        # Clean pest name (strip Latin binomial in parentheses if very long, keep readable)
                        pest_clean = re.sub(r"\s+", " ", c1).strip(" ,;")
                        if not pest_clean or normalize_token(pest_clean) == "other / not sure":
                            skipped += 1
                            continue

                        # Canonical key matching safety_checker.py
                        parsed_ings = parse_ingredients_cell(ingredients_cell)
                        canon_ing_key = "+".join(f"{i.normalized_name}:{i.strength_percent:g}" for i in parsed_ings)
                        key = (canon_ing_key, formulation, current_crop, normalize_token(pest_clean))
                        if key in deduped:
                            continue

                        deduped[key] = [
                            ingredients_cell,
                            formulation,
                            current_crop,
                            pest_clean,
                            f"{dose_min:g}",
                            f"{dose_max:g}",
                            dose_unit,
                            f"{water_min:g}",
                            f"{water_max:g}",
                            f"{wait_days:g}",
                            f"{source_label} p.{page_num}",
                        ]

    rows_sorted = sorted(deduped.values(), key=lambda r: (str(r[2]), str(r[0]).lower(), str(r[3]).lower()))
    with out_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(APPROVED_HEADERS)
        writer.writerows(rows_sorted)

    return len(rows_sorted), skipped


def main() -> None:
    banned_out = Path("data/banned.csv")
    approved_out = Path("data/approved_uses.csv")

    banned_count = extract_banned_csv(banned_out)
    approved_count, skipped_count = extract_approved_uses_csv(approved_out)

    print(f"Wrote {banned_count} rows to {banned_out}")
    print(f"Wrote {approved_count} rows to {approved_out} (skipped {skipped_count} non-standard/incomplete rows)")

    dataset = load_csv_dataset("data")
    print(
        f"Validation via load_csv_dataset('data'): ready={dataset.ready}, "
        f"approved={len(dataset.approved_rows)}, banned={len(dataset.banned_rows)}, "
        f"error={dataset.error_reason}"
    )
    if not dataset.ready:
        raise SystemExit(1)


if __name__ == "__main__":
    main()
