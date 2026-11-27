"""
POST /api/calculate-dose: verifies the signed reading, runs the safety gate and
dose calculator, and returns the dose or refusal with signed speech text.
"""

from __future__ import annotations

import math
from typing import Any, Callable

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from backend.core.config import AppConfig
from backend.core.logger import log_function_call
from backend.core.request_guards import read_json_body
from backend.core.signer import sign_payload, verify_signed_payload
from backend.services.csv_loader import load_csv_dataset
from backend.services.dose_calculator import calculate_dose
from backend.services.safety_checker import check_safety_and_match
from backend.services.templates import (
    SupportedLanguage,
    build_approved_speech_payload,
    build_refusal_speech_payload,
)


def _is_supported_language(val: Any) -> bool:
    return val in ("en", "kn", "hi")


def _is_supported_crop(val: Any) -> bool:
    return val in ("rice", "cotton")


def build_router(config: AppConfig, get_now_ms: Callable[[], int]) -> APIRouter:
    router = APIRouter()

    @router.post("/api/calculate-dose")
    async def calculate_dose_endpoint(request: Request) -> JSONResponse:
        body, err_resp = await read_json_body(request, config)
        if err_resp is not None or body is None:
            return err_resp  # type: ignore[return-value]

        log_function_call(
            "POST /api/calculate-dose",
            {
                "crop": body.get("crop"),
                "pest": body.get("pest"),
                "plotAcres": body.get("plotAcres"),
                "tankLitres": body.get("tankLitres"),
                "language": body.get("language"),
            },
        )

        current_now = get_now_ms()
        signed_reading = body.get("signedReading")

        sig_check = verify_signed_payload(
            domain="label-reading",
            envelope=signed_reading,
            secret=config.hmac_secret,
            now_ms=current_now,
        )
        if not sig_check.valid or not isinstance(signed_reading, dict):
            return JSONResponse(
                status_code=403,
                content={
                    "error": f"Invalid or expired label reading ({sig_check.reason or 'invalid'}). Please retake the photo."
                },
            )

        raw_language = body.get("language")
        if not _is_supported_language(raw_language):
            return JSONResponse(
                status_code=400,
                content={"error": 'Language must be "en" (English), "kn" (Kannada), or "hi" (Hindi).'},
            )
        language: SupportedLanguage = raw_language

        crop = body.get("crop")
        pest = body.get("pest", "").strip() if isinstance(body.get("pest"), str) else ""

        try:
            plot_acres = float(body.get("plotAcres"))  # type: ignore[arg-type]
            tank_litres = float(body.get("tankLitres"))  # type: ignore[arg-type]
        except (TypeError, ValueError):
            plot_acres = float("nan")
            tank_litres = float("nan")

        if (
            not _is_supported_crop(crop)
            or not pest
            or not math.isfinite(plot_acres)
            or plot_acres <= 0
            or plot_acres > 10_000
            or not math.isfinite(tank_litres)
            or tank_litres <= 0
            or tank_litres > 5_000
        ):
            speech = build_refusal_speech_payload("invalid_farm_input", language)
            signed_speech = sign_payload(
                domain="speech-text",
                payload=speech,
                secret=config.hmac_secret,
                ttl_ms=config.hmac_ttl_ms,
                now_ms=current_now,
            )
            return JSONResponse(
                status_code=200,
                content={
                    "outcome": "refused",
                    "isTestData": config.is_test_data,
                    "reasonCode": "invalid_farm_input",
                    "reasonDetail": "Crop, pest, plot size (acres), and sprayer tank size (litres) must all be valid positive values.",
                    "signedSpeech": signed_speech,
                },
            )

        dataset = load_csv_dataset(config.data_dir)
        safety_outcome = check_safety_and_match(
            dataset=dataset,
            reading=signed_reading["payload"],
            crop=crop,
            pest=pest,
        )

        if not safety_outcome.approved or safety_outcome.matched_row is None:
            reason_code = safety_outcome.reason_code or "unapproved_use"
            speech = build_refusal_speech_payload(reason_code, language)
            signed_speech = sign_payload(
                domain="speech-text",
                payload=speech,
                secret=config.hmac_secret,
                ttl_ms=config.hmac_ttl_ms,
                now_ms=current_now,
            )
            refused_body: dict[str, Any] = {
                "outcome": "refused",
                "isTestData": config.is_test_data,
                "reasonCode": reason_code,
                "reasonDetail": f"{safety_outcome.reason_detail} Please ask your agriculture officer.",
                "signedSpeech": signed_speech,
            }
            if safety_outcome.matched_banned_row is not None:
                refused_body["matchedBannedStatus"] = safety_outcome.matched_banned_row.status
            return JSONResponse(status_code=200, content=refused_body)

        dose = calculate_dose(
            row=safety_outcome.matched_row,
            plot_acres=plot_acres,
            tank_litres=tank_litres,
        )
        speech = build_approved_speech_payload(dose, language)
        signed_speech = sign_payload(
            domain="speech-text",
            payload=speech,
            secret=config.hmac_secret,
            ttl_ms=config.hmac_ttl_ms,
            now_ms=current_now,
        )
        return JSONResponse(
            status_code=200,
            content={
                "outcome": "approved",
                "isTestData": config.is_test_data,
                "dose": dose,
                "signedSpeech": signed_speech,
            },
        )

    return router
