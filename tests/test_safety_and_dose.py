"""
Safety gate, dose math edge cases, HMAC enforcement, and English/Kannada/Hindi
speech template verification suite for LabelBol.
"""

from __future__ import annotations

import base64
import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from backend.app import create_app
from backend.core.config import load_config
from backend.core.signer import sign_payload
from backend.services.csv_loader import load_csv_dataset
from backend.services.dose_calculator import calculate_dose
from backend.services.label_reader import read_label_from_image
from backend.services.safety_checker import (
    check_safety_and_match,
    contains_whole_word_ingredient,
    is_ingredient_present_in_composition_text,
)
from backend.services.tts_service import synthesize_signed_speech

TEST_SECRET = "0123456789abcdef0123456789abcdef-strong-secret"


def test_header_only_data_csvs_refuse_every_dose(tmp_path: Path) -> None:
    (tmp_path / "approved_uses.csv").write_text(
        "ingredients,formulation,crop,pest,dose_min_per_ha,dose_max_per_ha,dose_unit,water_min_l_per_ha,water_max_l_per_ha,waiting_days,source\n",
        encoding="utf-8",
    )
    (tmp_path / "banned.csv").write_text(
        "ingredient,status,note,source\n",
        encoding="utf-8",
    )
    empty_dataset = load_csv_dataset(str(tmp_path))
    assert empty_dataset.ready is False

    valid_reading = {
        "is_pesticide_label": True,
        "is_readable": True,
        "composition_text": "Buprofezin 25% SC",
        "active_ingredients": [{"name": "Buprofezin", "strength_percent": 25}],
        "formulation_code": "SC",
    }

    outcome = check_safety_and_match(
        dataset=empty_dataset,
        reading=valid_reading,
        crop="rice",
        pest="Brown Planthopper",
    )
    assert outcome.approved is False
    assert outcome.reason_code == "data_unavailable"


def test_whole_word_banned_matcher_without_false_substring_hits() -> None:
    assert contains_whole_word_ingredient("Acephate", "Phorate") is False
    assert contains_whole_word_ingredient("Phorate", "Phorate") is True
    assert contains_whole_word_ingredient("Phorate 10G", "Phorate") is True
    assert contains_whole_word_ingredient("Paraquat dichloride", "Paraquat Dichloride") is True
    assert contains_whole_word_ingredient("2,4, 5-T", "2,4, 5-T") is True
    assert contains_whole_word_ingredient("2,4-D Ethyl Ester", "2,4, 5-T") is False
    # Verified CIB&RC spelling variants and aliases
    assert contains_whole_word_ingredient("Chlorpyrifos", "Chlorpyriphos") is True
    assert contains_whole_word_ingredient("Chlorpyriphos", "Chlorpyrifos") is True
    assert contains_whole_word_ingredient("Dichlorvos", "Dichlorovos") is True
    assert contains_whole_word_ingredient("DDT", "Dicohlro Diphenyl Trichloroethane (DDT)") is True
    assert contains_whole_word_ingredient("Disulfoton", "Thiodemeton / Disulfoton") is True
    assert contains_whole_word_ingredient("Gamma-HCH", "Lindane (Gamma-HCH)") is True

    fixture_dataset = load_csv_dataset("tests/fixtures")
    assert fixture_dataset.ready is True

    paraquat_outcome = check_safety_and_match(
        dataset=fixture_dataset,
        reading={
            "is_pesticide_label": True,
            "is_readable": True,
            "composition_text": "Paraquat Dichloride 24% SL",
            "active_ingredients": [{"name": "Paraquat Dichloride", "strength_percent": 24}],
            "formulation_code": "SL",
        },
        crop="cotton",
        pest="Jassids",
    )
    assert paraquat_outcome.approved is False
    assert paraquat_outcome.reason_code == "banned_ingredient"


def test_literal_composition_text_verification() -> None:
    assert (
        is_ingredient_present_in_composition_text(
            "Composition: Buprofezin a.i. 25.00% w/w, Other ingredients Q.S.",
            "Buprofezin",
            25,
        )
        is True
    )
    assert is_ingredient_present_in_composition_text("Buprofezin 2.5% SC", "Buprofezin", 25) is False
    assert is_ingredient_present_in_composition_text("B-PRO 25% SC Insecticide", "Buprofezin", 25) is False


def test_tnau_buprofezin_exact_floored_mixing_plan_numbers() -> None:
    dataset = load_csv_dataset("tests/fixtures")
    safety = check_safety_and_match(
        dataset=dataset,
        reading={
            "is_pesticide_label": True,
            "is_readable": True,
            "composition_text": "Buprofezin 25% SC",
            "active_ingredients": [{"name": "Buprofezin", "strength_percent": 25}],
            "formulation_code": "SC",
        },
        crop="rice",
        pest="Brown Planthopper",
    )
    assert safety.approved is True
    assert safety.matched_row is not None

    dose = calculate_dose(row=safety.matched_row, plot_acres=1, tank_litres=15)

    # 800 ml/ha / 2.47105 = 323.749... -> floored to 323.7 ml (NEVER 323.8)
    assert dose["totalProductMin"] == 323.7
    assert dose["totalProductMax"] == 323.7
    assert dose["waitingDays"] == 20
    assert len(dose["mixingPlans"]) == 2

    high_plan = dose["mixingPlans"][0]
    assert high_plan["isSpokenPlan"] is True
    assert high_plan["waterPerHaLitres"] == 500
    assert high_plan["totalWaterLitres"] == 202.3
    assert high_plan["fullTanks"] == 13
    assert high_plan["perFullTankMin"] == 24
    assert high_plan["perFullTankMax"] == 24
    assert high_plan["lastTank"] is not None
    assert high_plan["lastTank"]["waterLitres"] == 7.3
    assert high_plan["lastTank"]["productMin"] == 11.7

    low_plan = dose["mixingPlans"][1]
    assert low_plan["isSpokenPlan"] is False
    assert low_plan["waterPerHaLitres"] == 400
    assert low_plan["totalWaterLitres"] == 161.9
    assert low_plan["fullTanks"] == 10
    assert low_plan["perFullTankMin"] == 30
    assert low_plan["lastTank"] is not None
    assert low_plan["lastTank"]["waterLitres"] == 11.9
    assert low_plan["lastTank"]["productMin"] == 23.7


def test_dose_calculator_edge_cases() -> None:
    dataset = load_csv_dataset("tests/fixtures")

    # 1. Plot water smaller than 1 tank
    bupro_row = next(r for r in dataset.approved_rows if r.raw_ingredients == "Buprofezin 25%")
    sub_tank = calculate_dose(row=bupro_row, plot_acres=0.05, tank_litres=15)
    sub_plan = sub_tank["mixingPlans"][0]
    assert sub_plan["fullTanks"] == 0
    assert sub_plan["totalWaterLitres"] == 10.1
    assert sub_plan["lastTank"] is not None
    assert sub_plan["lastTank"]["waterLitres"] == 10.1
    assert sub_plan["lastTank"]["productMin"] == 16.1

    # 2. Exact full-tank multiple (no part tank)
    exact_row = next(r for r in dataset.approved_rows if r.raw_ingredients == "Imidacloprid 17.8%")
    exact_dose = calculate_dose(row=exact_row, plot_acres=2.47105, tank_litres=15)
    assert len(exact_dose["mixingPlans"]) == 1
    assert exact_dose["mixingPlans"][0]["totalWaterLitres"] == 450
    assert exact_dose["mixingPlans"][0]["fullTanks"] == 30
    assert exact_dose["mixingPlans"][0]["lastTank"] is None

    # 3. Combination product in reverse ingredient order + dose range
    combo_safety = check_safety_and_match(
        dataset=dataset,
        reading={
            "is_pesticide_label": True,
            "is_readable": True,
            "composition_text": "Imidacloprid 1.8% + Acephate 50% SP",
            "active_ingredients": [
                {"name": "Imidacloprid", "strength_percent": 1.8},
                {"name": "Acephate", "strength_percent": 50},
            ],
            "formulation_code": "SP",
        },
        crop="cotton",
        pest="Jassids",
    )
    assert combo_safety.approved is True
    assert combo_safety.matched_row is not None
    combo_dose = calculate_dose(row=combo_safety.matched_row, plot_acres=1, tank_litres=15)
    assert combo_dose["totalProductMax"] > combo_dose["totalProductMin"]

    # 4. Granule without water (0 L/ha)
    granule_row = next(r for r in dataset.approved_rows if r.raw_ingredients == "Cartap Hydrochloride 4%")
    granule_dose = calculate_dose(row=granule_row, plot_acres=1, tank_litres=15)
    assert granule_dose["isGranuleWithoutWater"] is True
    assert len(granule_dose["mixingPlans"]) == 0
    assert granule_dose["totalProductMin"] == 7587.8


def test_api_endpoints_hmac_and_multilingual_en_kn_hi() -> None:
    fake_now = [2_000_000_000]
    cfg = load_config(
        {
            "DATA_DIR": "tests/fixtures",
            "HMAC_SECRET": TEST_SECRET,
            "HMAC_TTL_MS": "60000",
        }
    )
    fake_wav = b"RIFF\x24\x00\x00\x00WAVEfmt "

    app = create_app(
        cfg,
        now_fn=lambda: fake_now[0],
        label_reader_fn=lambda _cfg, _img, _mime: {
            "is_pesticide_label": True,
            "is_readable": True,
            "composition_text": "Buprofezin 25% SC",
            "active_ingredients": [{"name": "Buprofezin", "strength_percent": 25}],
            "formulation_code": "SC",
        },
        tts_synthesizer_fn=lambda _cfg, signed_speech, _now: fake_wav
        if signed_speech["payload"]["text"]
        else b"",
    )
    client = TestClient(app)

    # 1. Metadata
    meta_res = client.get("/api/metadata")
    assert meta_res.status_code == 200
    meta = meta_res.json()
    assert meta["isTestData"] is True
    assert meta["dataReady"] is True
    assert "brown planthopper" in meta["pestsByCrop"]["rice"]
    assert meta["pestsByCrop"]["rice"][-1] == "other / not sure"

    # 2. Read label returns HMAC-signed reading
    tiny_png_b64 = (
        "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg=="
    )
    read_res = client.post("/api/read-label", json={"imageBase64": tiny_png_b64, "mimeType": "image/png"})
    assert read_res.status_code == 200
    signed_reading = read_res.json()["signedReading"]

    # 3. Tampered reading rejected with 403
    tampered_res = client.post(
        "/api/calculate-dose",
        json={
            "signedReading": {
                **signed_reading,
                "payload": {
                    **signed_reading["payload"],
                    "active_ingredients": [{"name": "Buprofezin", "strength_percent": 10}],
                },
            },
            "crop": "rice",
            "pest": "Brown Planthopper",
            "plotAcres": 1,
            "tankLitres": 15,
            "language": "kn",
        },
    )
    assert tampered_res.status_code == 403

    # 4. Valid Kannada request speaks ONLY higher-water plan (202.3, not 161.9)
    kn_res = client.post(
        "/api/calculate-dose",
        json={
            "signedReading": signed_reading,
            "crop": "rice",
            "pest": "Brown Planthopper",
            "plotAcres": 1,
            "tankLitres": 15,
            "language": "kn",
        },
    )
    assert kn_res.status_code == 200
    kn_body = kn_res.json()
    assert kn_body["outcome"] == "approved"
    assert kn_body["signedSpeech"]["payload"]["needsNativeSpeakerReview"] is True
    assert "202.3" in kn_body["signedSpeech"]["payload"]["text"]
    assert "161.9" not in kn_body["signedSpeech"]["payload"]["text"]

    # 5. /api/speak rejects tampered text (403) and accepts server-signed speech (200 audio/wav)
    tampered_speak = client.post(
        "/api/speak",
        json={
            "signedSpeech": {
                **kn_body["signedSpeech"],
                "payload": {**kn_body["signedSpeech"]["payload"], "text": "Mix 999 ml in 1 litre"},
            }
        },
    )
    assert tampered_speak.status_code == 403

    valid_speak = client.post("/api/speak", json={"signedSpeech": kn_body["signedSpeech"]})
    assert valid_speak.status_code == 200
    assert "audio/wav" in valid_speak.headers["content-type"]

    # 6. Expiry rejects both /api/calculate-dose and /api/speak (403)
    fake_now[0] += 61_000
    assert (
        client.post(
            "/api/calculate-dose",
            json={
                "signedReading": signed_reading,
                "crop": "rice",
                "pest": "Brown Planthopper",
                "plotAcres": 1,
                "tankLitres": 15,
                "language": "hi",
            },
        ).status_code
        == 403
    )
    assert client.post("/api/speak", json={"signedSpeech": kn_body["signedSpeech"]}).status_code == 403

    # 7. Reset clock: Hindi refusal & English approved/refused
    fake_now[0] = 2_000_000_000
    hi_refused = client.post(
        "/api/calculate-dose",
        json={
            "signedReading": signed_reading,
            "crop": "rice",
            "pest": "other / not sure",
            "plotAcres": 1,
            "tankLitres": 15,
            "language": "hi",
        },
    ).json()
    assert hi_refused["outcome"] == "refused"
    assert hi_refused["reasonCode"] == "pest_not_sure"
    assert "ask your agriculture officer" in hi_refused["reasonDetail"].lower()

    en_approved = client.post(
        "/api/calculate-dose",
        json={
            "signedReading": signed_reading,
            "crop": "rice",
            "pest": "Brown Planthopper",
            "plotAcres": 1,
            "tankLitres": 15,
            "language": "en",
        },
    ).json()
    assert en_approved["outcome"] == "approved"
    assert en_approved["signedSpeech"]["payload"]["language"] == "en"
    assert en_approved["signedSpeech"]["payload"]["needsNativeSpeakerReview"] is False
    assert "202.3" in en_approved["signedSpeech"]["payload"]["text"]
    assert "161.9" not in en_approved["signedSpeech"]["payload"]["text"]
    assert client.post("/api/speak", json={"signedSpeech": en_approved["signedSpeech"]}).status_code == 200

    en_refused = client.post(
        "/api/calculate-dose",
        json={
            "signedReading": signed_reading,
            "crop": "rice",
            "pest": "other / not sure",
            "plotAcres": 1,
            "tankLitres": 15,
            "language": "en",
        },
    ).json()
    assert en_refused["outcome"] == "refused"
    assert en_refused["signedSpeech"]["payload"]["language"] == "en"
    assert en_refused["signedSpeech"]["payload"]["needsNativeSpeakerReview"] is False
    assert "ask your agriculture officer" in en_refused["signedSpeech"]["payload"]["text"].lower()


@pytest.mark.skipif(not os.environ.get("GEMINI_API_KEY"), reason="GEMINI_API_KEY not set")
def test_live_gemini_smoke_check() -> None:
    cfg = load_config(
        {
            "DATA_DIR": "tests/fixtures",
            "HMAC_SECRET": TEST_SECRET,
            "GEMINI_API_KEY": os.environ["GEMINI_API_KEY"],
        }
    )
    dataset = load_csv_dataset("tests/fixtures")
    bupro_path = Path("data/photos/buprofezin-25sc-bpro.jpg")
    if bupro_path.exists():
        reading = read_label_from_image(
            config=cfg,
            image_base64=base64.b64encode(bupro_path.read_bytes()).decode("ascii"),
            mime_type="image/jpeg",
        )
        assert reading["is_pesticide_label"] is True
        assert reading["formulation_code"] == "SC"
        safety = check_safety_and_match(
            dataset=dataset,
            reading=reading,
            crop="rice",
            pest="Brown Planthopper",
        )
        assert safety.approved is True

    signed_en = sign_payload(
        domain="speech-text",
        payload={
            "text": "No dose can be given. Please ask your agriculture officer.",
            "language": "en",
            "needsNativeSpeakerReview": False,
        },
        secret=TEST_SECRET,
        ttl_ms=60_000,
    )
    wav = synthesize_signed_speech(config=cfg, signed_speech=signed_en)
    assert len(wav) > 44
    assert wav[:4] == b"RIFF"
    assert wav[8:12] == b"WAVE"
