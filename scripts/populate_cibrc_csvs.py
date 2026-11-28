"""
Extracts official CIB&RC tables from PDFs in data/files/ into:
- data/banned.csv
- data/approved_uses.csv

Run from the repo root: uv run python -m scripts.populate_cibrc_csvs

Never invents dose, water, waiting-period, or banned data. An approved-use row is
kept only when its product heading and table layout are read completely and the
active-ingredient column agrees with dose x strength. Everything else is left out
(so the app refuses) and listed in data/approved_uses_skipped.csv.
"""

from __future__ import annotations

import csv
import re
from dataclasses import dataclass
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
SOLID_FORMULATIONS = {"SP", "WP", "WG", "WDG", "GR", "CG", "SG", "DP", "DF", "DS", "WS", "TB", "RB", "G"}
GRANULE_FORMULATIONS = {"GR", "CG", "DP"}
SEED_TREATMENT_FORMULATIONS = {"FS", "WS", "DS"}
KNOWN_FORMULATIONS = LIQUID_FORMULATIONS | SOLID_FORMULATIONS

_FORMULATION_RE = re.compile(
    r"\b(" + "|".join(sorted(KNOWN_FORMULATIONS, key=len, reverse=True)) + r")\b",
    re.IGNORECASE,
)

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
    Parses a product heading like 'Buprofezin 25 % SC' or
    'Acephate 50% + Imidacloprid 1.8% SP' into (ingredients_cell, formulation).
    Returns None for anything it cannot read completely.
    """
    text = _clean_text(header_text)
    if not text or "%" not in text or len(text) > 160 or re.match(r"(?i)(for|note)\b", text):
        return None

    cleaned = re.sub(r"(\d)\.\s+(\d)", r"\1.\2", text)  # "22. 0%" -> "22.0%"
    cleaned = re.sub(r"\b(?:w\s*/\s*w|w\s*/\s*v|v\s*/\s*v|m\s*/\s*m|a\.?i\.?|min\.?)/?(?=\s|$|\+)", " ", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\bgranules?\s*$", "GR", cleaned, flags=re.IGNORECASE)
    cleaned = re.sub(r"\([^)]*\)", "", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()

    matches = list(_FORMULATION_RE.finditer(cleaned))
    if not matches:
        return None
    formulation = matches[-1].group(1).upper()
    if formulation == "G":
        formulation = "GR"

    ing_raw = cleaned[: matches[-1].start()].strip(" -–—,")
    parts = [p.strip() for p in ing_raw.split("+") if p.strip()]
    if not parts:
        return None

    formatted: list[str] = []
    for part in parts:
        match = re.fullmatch(r"(.+?)\s*(\d+(?:\.\d+)?)\s*%", part)
        if not match:
            return None
        name = match.group(1).strip(" -–—,")
        percent = float(match.group(2))
        if not name or len(name) > 45 or "%" in name or percent <= 0 or percent > 100:
            return None
        formatted.append(f"{name} {percent:g}%")

    cell = " + ".join(formatted)
    try:
        parse_ingredients_cell(cell)
    except ValueError:
        return None
    return cell, formulation


@dataclass(frozen=True)
class Amount:
    """A printed quantity or range. `unit` is 'g', 'ml' or None when not printed."""

    low: float
    high: float
    unit: str | None


_UNIT = r"(kg|gms?|grams?|g|ml|ltrs?|lit(?:re|er)?s?|lt|l)"
_SUM = r"\(?\s*(\d+(?:\.\d+)?(?:\s*\+\s*\d+(?:\.\d+)?)*)\s*\)?"
_AMOUNT_RE = re.compile(rf"{_SUM}\s*{_UNIT}?\.?(?:\s*-\s*{_SUM}\s*{_UNIT}?\.?)?")


def _normalise_numbers(raw: str) -> str:
    text = _clean_text(raw).lower().replace("–", "-").replace("—", "-")
    text = re.sub(r"(?<=\d),(?=\d{3}\b)", "", text)
    return re.sub(r"(?<=[\d)a-z.])\s+to\s+(?=[\d(])", " - ", text).strip(" .")


def parse_amount(raw: str) -> Amount | None:
    """
    Reads a whole cell as one amount, range or '+' sum. Kilograms become grams and
    litres become millilitres. Returns None if anything else is in the cell.
    """
    match = _AMOUNT_RE.fullmatch(_normalise_numbers(raw))
    if not match:
        return None
    first, first_unit, second, second_unit = match.groups()

    def total(expr: str) -> float:
        return sum(float(part) for part in expr.split("+"))

    low = total(first)
    high = total(second) if second else low

    def family(unit: str | None) -> tuple[str | None, float]:
        if unit is None:
            return None, 1.0
        if unit == "kg":
            return "g", 1000.0
        if unit.startswith("g"):
            return "g", 1.0
        if unit == "ml":
            return "ml", 1.0
        return "ml", 1000.0

    printed = {u for u in (first_unit, second_unit) if u}
    if len({family(u) for u in printed}) > 1:
        return None
    unit, factor = family(next(iter(printed), None))
    low, high = low * factor, high * factor
    if low <= 0 or high < low:
        return None
    return Amount(round(low, 3), round(high, 3), unit)


def _ai_matches(ai: Amount, product: Amount, percent: float) -> bool:
    """True when the active-ingredient column agrees with dose x strength."""
    for ai_value, product_value in ((ai.low, product.low), (ai.high, product.high)):
        ratio = ai_value / (product_value * percent / 100.0)
        if not 0.85 <= ratio <= 1.25:
            return False
    return True


def parse_dose(ai_cell: str, dose_cell: str, ingredients_cell: str, formulation: str) -> tuple[float, float, str] | None:
    """
    Returns (min, max, unit) of formulated product per hectare, only when the
    row's own active-ingredient column confirms it. This catches unit mix-ups
    (1000x errors) and rows filed under the wrong product.
    """
    product = parse_amount(dose_cell)
    ai = parse_amount(ai_cell)
    if product is None or ai is None:
        return None
    percent = sum(i.strength_percent for i in parse_ingredients_cell(ingredients_cell))
    default_unit = "ml" if formulation in LIQUID_FORMULATIONS else "g"

    scales = [(1.0, 1.0)]
    if product.unit is None:
        scales.append((1.0, 1000.0))  # product printed in kg or L without saying so
    if ai.unit is None:
        if product.unit is not None:
            scales.append((1000.0, 1.0))  # active ingredient printed in kg
        else:
            scales.append((1000.0, 1000.0))

    for ai_scale, product_scale in scales:
        scaled_ai = Amount(ai.low * ai_scale, ai.high * ai_scale, ai.unit)
        scaled = Amount(product.low * product_scale, product.high * product_scale, product.unit)
        if _ai_matches(scaled_ai, scaled, percent):
            if formulation in GRANULE_FORMULATIONS:
                bounds_ok = 500 <= scaled.low and scaled.high <= 50_000
            else:
                bounds_ok = 20 <= scaled.low and scaled.high <= 10_000
            if not bounds_ok:
                return None
            return round(scaled.low, 3), round(scaled.high, 3), product.unit or default_unit
    return None


def parse_water(raw: str, formulation: str) -> tuple[float, float] | None:
    """Spray water in litres per hectare. Granules and dusts are applied without water."""
    text = _normalise_numbers(raw)
    if formulation in GRANULE_FORMULATIONS:
        if text in ("", "-", "--", "na", "n/a", "nil", "broadcast", "broadcasting", "direct broadcast"):
            return 0.0, 0.0
        return None
    text = re.sub(r"\s*(?:ltrs?|lit(?:re|er)?s?|lt|l)\b\.?(?:\s*(?:of )?water)?", "", text)
    match = re.fullmatch(r"(\d+(?:\.\d+)?)(?:\s*-\s*(\d+(?:\.\d+)?))?", text.strip(" ."))
    if not match:
        return None
    low = float(match.group(1))
    high = float(match.group(2) or match.group(1))
    # Below 100 L/ha is drone or special equipment, not a knapsack tank.
    if not 100 <= low <= high <= 2000:
        return None
    return low, high


def parse_waiting_days(raw: str) -> float | None:
    """Days to wait before harvest. A printed range uses the longer wait."""
    text = _normalise_numbers(raw)
    match = re.fullmatch(r"(\d{1,3})(?:\s*-\s*(\d{1,3}))?(?:\s*days?)?", text)
    if not match:
        return None
    value = float(match.group(2) or match.group(1))
    return value if value <= 180 else None


def parse_crop(raw: str) -> tuple[str, str] | None:
    """
    Returns (crop, qualifier) for rice or cotton field uses. The qualifier keeps
    wording such as 'Direct seeded rice' so it is not lost.
    """
    text = _clean_text(raw)
    low = text.lower()
    if re.search(r"nursery|stor|grain|non[- ]?crop|seed(?!ed)", low):
        return None
    if re.search(r"\b(?:rice|paddy)\b", low):
        crop = "rice"
    elif re.search(r"\bcotton\b", low):
        crop = "cotton"
    else:
        return None
    rest = re.sub(r"\b(?:rice|paddy|cotton|crop)\b|[()\[\]]", " ", low)
    rest = re.sub(r"\s+", " ", rest).strip(" -,*")
    return crop, (text if rest else "")


def logical_cells(row: list[str | None]) -> list[str]:
    """
    Turns a pdfplumber row into logical columns. None cells are parts of merged
    cells. A merged crop cell above becomes an empty first column.
    """
    if not row:
        return []
    cells = [_clean_text(c) for c in row[1:] if c is not None]
    cells.insert(0, _clean_text(row[0]))
    if len(cells) > 6:
        cells = cells[:1] + [c for c in cells[1:] if c]
    return cells


def _page_items(page) -> list[tuple[float, str, object]]:
    """Table rows and text lines outside tables, in reading order."""
    items: list[tuple[float, str, object]] = []
    boxes = []
    for table in page.find_tables():
        boxes.append(table.bbox)
        for row, values in zip(table.rows, table.extract()):
            items.append((row.bbox[1], "row", values))
    for line in page.extract_text_lines():
        if not any(box[1] - 2 <= line["top"] <= box[3] + 2 for box in boxes):
            items.append((line["top"], "line", line["text"]))
    return sorted(items, key=lambda item: item[0])


def _looks_like_heading(text: str) -> bool:
    """True for text naming a product strength, readable or not."""
    return bool(re.search(r"(?i)%|\bg(?:m)?\s*/\s*l(?:it(?:re|er)?)?\b|\d\s*(?:gr|cg|sc|ec|sl|wp|wg)\b", text))


def read_pdf_rows(source_label: str, pdf_path: Path):
    """Yields ('row', fields) for accepted rice/cotton rows and ('skip', fields) for the rest."""
    product: tuple[str, str] | None = None
    heading = ""
    crop: tuple[str, str] | None = None

    with pdfplumber.open(pdf_path) as pdf:
        for page_num, page in enumerate(pdf.pages, start=1):
            for _, kind, value in _page_items(page):
                if kind == "line":
                    text = _clean_text(str(value))
                    if _looks_like_heading(text):
                        product, heading, crop = _parse_product_header(text), text, None
                    continue

                filled = [_clean_text(c) for c in value if c and _clean_text(c)]
                if not filled:
                    continue
                joined = " ".join(filled)
                if re.match(r"(?i)(crop\b|herbicide name|name of|usage\b|use\b)", filled[0]) or filled[0].lower().startswith("a.i"):
                    continue
                first = _clean_text(value[0])
                # A product heading starts in the first column and names a strength.
                if first and len(filled) < 4 and _looks_like_heading(first):
                    product, heading, crop = _parse_product_header(joined), joined, None
                    continue
                if len(filled) == 1:
                    # A lone crop name or a wrapped fragment. A lone first-column
                    # value ends the previous crop so it is not carried over.
                    if first:
                        crop = parse_crop(first)
                    continue

                cells = logical_cells(value)
                if cells and cells[0]:
                    crop = parse_crop(cells[0])
                if crop is None:
                    continue

                fields = {"crop": crop[0], "heading": heading, "text": joined, "source": f"{source_label} p.{page_num}"}
                reason = None
                if product is None:
                    reason = "product heading not read"
                elif product[1] in SEED_TREATMENT_FORMULATIONS:
                    reason = "seed treatment (not a per-hectare spray)"
                elif len(cells) != 6 or not cells[1]:
                    reason = "table layout not read"
                else:
                    _, pest, ai_cell, dose_cell, water_cell, wait_cell = cells
                    pest = re.sub(r"\s*,\s*", ", ", pest).strip(" ,;")
                    dose = parse_dose(ai_cell, dose_cell, *product)
                    water = parse_water(water_cell, product[1])
                    wait = parse_waiting_days(wait_cell)
                    if re.search(r"(?i)seed[- ]?borne?|seed born", pest) or normalize_token(pest) == "other / not sure":
                        reason = "not a field pest use"
                    elif dose is None:
                        reason = "dose not confirmed by the active-ingredient column"
                    elif water is None:
                        reason = "water volume not usable"
                    elif wait is None:
                        reason = "waiting period not stated"
                    else:
                        if crop[1]:
                            pest = f"{pest} ({crop[1]})"
                        yield "row", {
                            **fields,
                            "values": [
                                product[0], product[1], crop[0], pest,
                                f"{dose[0]:g}", f"{dose[1]:g}", dose[2],
                                f"{water[0]:g}", f"{water[1]:g}", f"{wait:g}",
                                fields["source"],
                            ],
                        }
                        continue
                yield "skip", {**fields, "reason": reason}


def extract_approved_uses_csv(out_path: Path, skipped_path: Path | None = None) -> tuple[int, int]:
    """
    Extracts rice and cotton approved uses from the MUP PDFs. Anything doubtful is
    left out (the app then refuses) and listed in skipped_path for review.
    """
    found: dict[tuple[str, str, str, str], list[list[str]]] = {}
    skipped: list[list[str]] = []

    for source_label, pdf_path in MUP_PDFS:
        if not pdf_path.exists():
            raise SystemExit(f"Missing source PDF: {pdf_path}")
        for kind, item in read_pdf_rows(source_label, pdf_path):
            if kind == "skip":
                skipped.append([item["reason"], item["crop"], item["heading"], item["text"], item["source"]])
                continue
            values = item["values"]
            ingredients = "+".join(f"{i.normalized_name}:{i.strength_percent:g}" for i in parse_ingredients_cell(values[0]))
            key = (ingredients, values[1], values[2], normalize_token(values[3]))
            found.setdefault(key, []).append(values)

    rows: list[list[str]] = []
    for matches in found.values():
        if len({tuple(m[4:10]) for m in matches}) == 1:
            rows.append(matches[0])
        else:
            for m in matches:
                skipped.append(["conflicting entries in the PDFs", m[2], f"{m[0]} {m[1]}", " | ".join(m[3:10]), m[10]])

    rows.sort(key=lambda r: (r[2], r[0].lower(), r[3].lower()))
    with out_path.open("w", encoding="utf-8", newline="") as f:
        writer = csv.writer(f)
        writer.writerow(APPROVED_HEADERS)
        writer.writerows(rows)

    if skipped_path is not None:
        with skipped_path.open("w", encoding="utf-8", newline="") as f:
            writer = csv.writer(f)
            writer.writerow(["reason", "crop", "heading", "row_text", "source"])
            writer.writerows(skipped)

    return len(rows), len(skipped)


def main() -> None:
    banned_out = Path("data/banned.csv")
    approved_out = Path("data/approved_uses.csv")

    banned_count = extract_banned_csv(banned_out)
    approved_count, skipped_count = extract_approved_uses_csv(approved_out, Path("data/approved_uses_skipped.csv"))

    print(f"Wrote {banned_count} rows to {banned_out}")
    print(f"Wrote {approved_count} rows to {approved_out} (left out {skipped_count} rows, see data/approved_uses_skipped.csv)")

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
