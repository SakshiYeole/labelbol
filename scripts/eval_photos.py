"""
Non-destructive batch label-photo evaluation CLI script for LabelBol.
Run from the repo root: uv run python -m scripts.eval_photos
Reads hand-filled expectations from data/photos/expected.csv (or EVAL_EXPECTED_CSV),
runs gemini-4-hydrogen label reading + deterministic safety and dose calculation
against DATA_DIR without modifying any file, and reports:
- Wrong doses (MUST BE 0; exits with code 1 if > 0)
- Correct doses
- Correct refusals
- False refusals
"""

from __future__ import annotations

import base64
import os
import sys
from pathlib import Path

from dotenv import load_dotenv

from backend.core.config import load_config
from backend.services.csv_loader import load_csv_dataset, parse_csv_records
from backend.services.dose_calculator import calculate_dose
from backend.services.label_reader import read_label_from_image
from backend.services.safety_checker import check_safety_and_match
from backend.services.templates import format_decimal

EXPECTED_HEADERS = [
    "photo",
    "crop",
    "pest",
    "plot_acres",
    "tank_litres",
    "expected_result",
    "expected_total",
    "expected_reason",
]


def _infer_mime_type(file_path: Path) -> str:
    ext = file_path.suffix.lower()
    if ext == ".png":
        return "image/png"
    if ext == ".webp":
        return "image/webp"
    return "image/jpeg"


def run_photo_evaluation() -> None:
    load_dotenv()
    config = load_config()
    expected_csv_path = Path(os.environ.get("EVAL_EXPECTED_CSV", "data/photos/expected.csv")).resolve()
    photos_dir = Path(os.environ.get("EVAL_PHOTOS_DIR", "data/photos")).resolve()

    if not expected_csv_path.exists():
        print(f"Expected CSV not found at {expected_csv_path}", file=sys.stderr)
        sys.exit(1)

    records = parse_csv_records(expected_csv_path.read_text(encoding="utf-8"))
    if not records:
        print(f"Expected CSV at {expected_csv_path} has no header row.", file=sys.stderr)
        sys.exit(1)

    headers = [h.lower() for h in records[0]]
    if headers != EXPECTED_HEADERS:
        print(
            f"Invalid headers in {expected_csv_path}. Expected: {','.join(EXPECTED_HEADERS)}",
            file=sys.stderr,
        )
        sys.exit(1)

    if len(records) == 1:
        print(
            f"No evaluation rows in {expected_csv_path} yet (header-only). "
            "Add hand-checked rows to run photo evaluation."
        )
        return

    if not config.gemini_api_key:
        print("GEMINI_API_KEY must be set to evaluate real label photos.", file=sys.stderr)
        sys.exit(1)

    dataset = load_csv_dataset(config.data_dir)
    print(
        f'Evaluating {len(records) - 1} photo case(s) using DATA_DIR="{config.data_dir}" '
        f'(ready={dataset.ready}) and LABEL_MODEL="{config.label_model}"...'
    )

    wrong_doses = 0
    correct_doses = 0
    correct_refusals = 0
    false_refusals = 0

    for idx, row in enumerate(records[1:], start=1):
        (
            photo_name,
            raw_crop,
            pest,
            raw_plot_acres,
            raw_tank_litres,
            raw_expected_result,
            raw_expected_total,
            raw_expected_reason,
        ) = row

        photo_path = (photos_dir / photo_name).resolve()
        if not photo_path.exists():
            print(f"[Row {idx}] Photo file not found: {photo_path}", file=sys.stderr)
            sys.exit(1)

        crop = raw_crop.strip().lower()
        plot_acres = float(raw_plot_acres)
        tank_litres = float(raw_tank_litres)
        expected_result = raw_expected_result.strip().lower()
        expected_total = raw_expected_total.strip()
        expected_reason = raw_expected_reason.strip().lower()

        reading = read_label_from_image(
            config=config,
            image_base64=base64.b64encode(photo_path.read_bytes()).decode("ascii"),
            mime_type=_infer_mime_type(photo_path),
        )
        safety = check_safety_and_match(dataset=dataset, reading=reading, crop=crop, pest=pest)

        if safety.approved and safety.matched_row is not None:
            dose = calculate_dose(row=safety.matched_row, plot_acres=plot_acres, tank_litres=tank_litres)
            if abs(dose["totalProductMax"] - dose["totalProductMin"]) < 1e-6:
                actual_total = format_decimal(dose["totalProductMin"])
            else:
                actual_total = (
                    f"{format_decimal(dose['totalProductMin'])}-{format_decimal(dose['totalProductMax'])}"
                )

            if expected_result == "dose" and actual_total == expected_total:
                correct_doses += 1
                print(f"[PASS - DOSE] {photo_name}: total={actual_total} {dose['doseUnit']}")
            else:
                wrong_doses += 1
                print(
                    f"[CRITICAL - WRONG DOSE] {photo_name}: expected ({expected_result}, "
                    f"total={expected_total}), got dose total={actual_total} {dose['doseUnit']}",
                    file=sys.stderr,
                )
        elif expected_result == "refuse":
            reason_code = safety.reason_code or ""
            correct_refusals += 1
            if not expected_reason or reason_code.lower() == expected_reason:
                print(f"[PASS - REFUSE] {photo_name}: reason={reason_code}")
            else:
                print(
                    f"[WARN - REFUSE REASON DIFF] {photo_name}: expected={expected_reason}, got={reason_code}",
                    file=sys.stderr,
                )
        else:
            false_refusals += 1
            print(
                f"[FALSE REFUSAL] {photo_name}: expected dose ({expected_total}), "
                f"got refusal ({safety.reason_code}: {safety.reason_detail})",
                file=sys.stderr,
            )

    print("\n--- LabelBol Photo Evaluation Summary ---")
    print(f"Wrong doses (must be 0): {wrong_doses}")
    print(f"Correct doses:           {correct_doses}")
    print(f"Correct refusals:        {correct_refusals}")
    print(f"False refusals:          {false_refusals}")

    if wrong_doses > 0:
        sys.exit(1)


if __name__ == "__main__":
    run_photo_evaluation()
