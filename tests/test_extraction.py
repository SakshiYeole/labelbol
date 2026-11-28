"""
Tests for the CIB&RC extraction rules and for the generated data/ tables.
Expected demo values were read from the official PDF pages named in each test.
"""

from __future__ import annotations

from backend.services.csv_loader import load_csv_dataset
from backend.services.safety_checker import check_safety_and_match
from scripts.populate_cibrc_csvs import (
    _parse_product_header,
    parse_amount,
    parse_dose,
    parse_water,
)


def _reading(name: str, percent: float, code: str) -> dict:
    return {
        "is_pesticide_label": True,
        "is_readable": True,
        "composition_text": f"{name} {percent:g}% {code}",
        "active_ingredients": [{"name": name, "strength_percent": percent}],
        "formulation_code": code,
    }


def test_litres_and_kilograms_are_converted() -> None:
    assert parse_amount("1-1.5 ltrs.").low == 1000
    assert parse_amount("1-1.5 ltrs.").high == 1500
    assert parse_amount("2.5-4 ltrs").unit == "ml"
    assert parse_amount("15.0 kg").low == 15000
    assert parse_amount("625 ml (10-15 DAT)") is None
    assert parse_dose("0.3-0.45 kg", "1-1.5 ltrs.", "Anilofos 30%", "EC") == (1000, 1500, "ml")
    # Granules printed in kilograms with no unit, confirmed by the a.i. column.
    assert parse_dose("60", "10", "Fipronil 0.6%", "GR") == (10000, 10000, "g")


def test_dose_must_agree_with_active_ingredient_column() -> None:
    assert parse_dose("200", "800", "Buprofezin 25%", "SC") == (800, 800, "ml")
    # A 20% product's row must not be accepted under a 10% product heading.
    assert parse_dose("250 - 300", "1250 - 1500", "Pyridalyl 10%", "EC") is None
    assert parse_dose("-", "1000", "Cypermethrin 3% + Quinalphos 20%", "EC") is None


def test_unreadable_headings_and_unusable_water_are_rejected() -> None:
    assert _parse_product_header("Buprofezin 25 % SC") == ("Buprofezin 25%", "SC")
    assert _parse_product_header("Chlorfenapyr 240 g/L SC") is None
    assert _parse_product_header("Quinalphos 20 % AF") is None
    assert parse_water("400 – 500", "SC") == (400, 500)
    assert parse_water("25", "SC") is None
    assert parse_water("Depending on size of tree", "SL") is None
    assert parse_water("-", "GR") == (0, 0)


def test_demo_bottles_against_generated_tables() -> None:
    dataset = load_csv_dataset("data")
    assert dataset.ready

    # Insecticides MUP p.10
    bupro = check_safety_and_match(
        dataset=dataset,
        reading=_reading("Buprofezin", 25, "SC"),
        crop="rice",
        pest="Brown plant hopper, Green leaf hopper, White Back Plant Hopper",
    ).matched_row
    assert (bupro.dose_min_per_ha, bupro.dose_max_per_ha, bupro.dose_unit) == (800, 800, "ml")
    assert (bupro.water_min_l_per_ha, bupro.water_max_l_per_ha, bupro.waiting_days) == (400, 500, 20)

    # Insecticides MUP p.36
    imida = check_safety_and_match(
        dataset=dataset,
        reading=_reading("Imidacloprid", 17.8, "SL"),
        crop="rice",
        pest="Brown plant hopper, White backed plant hopper, Green leaf hopper",
    ).matched_row
    assert (imida.dose_min_per_ha, imida.dose_max_per_ha, imida.dose_unit) == (100, 125, "ml")
    assert (imida.water_min_l_per_ha, imida.water_max_l_per_ha, imida.waiting_days) == (500, 700, 40)

    paraquat = check_safety_and_match(
        dataset=dataset,
        reading=_reading("Paraquat Dichloride", 24, "SL"),
        crop="rice",
        pest="Brown plant hopper",
    )
    assert paraquat.reason_code == "banned_ingredient"


def test_generated_doses_are_in_a_plausible_range() -> None:
    for row in load_csv_dataset("data").approved_rows:
        assert 20 <= row.dose_min_per_ha <= row.dose_max_per_ha <= 50_000, row
