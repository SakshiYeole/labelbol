"""
Server-side spoken farm-input parser using the Gemini Interactions API.
Use cases: Lets farmers speak their crop (rice/cotton), pest or disease, plot
size in acres, and sprayer tank size in litres in Kannada, Hindi, or English.
Sends audio to gemini-4-hydrogen with store=False and structured JSON output,
then deterministically validates every extracted field against the approved
pest list and numeric safety bounds. Never touches bottle label readings or doses.
"""

from __future__ import annotations

import json
import math
from typing import Any

from backend.core.config import AppConfig
from backend.core.logger import log_function_call, log_gemini_call
from backend.services.csv_loader import normalize_token
from backend.services.gemini_client import create_interaction
from backend.services.label_reader import _extract_structured_json_string

VOICE_SYSTEM_INSTRUCTION = "\n".join(
    [
        "You extract farm spraying parameters spoken by an Indian farmer in Kannada, Hindi, English, or mixed speech.",
        "RULES:",
        '1. Extract ONLY what the farmer actually spoke. Never invent or guess missing values — return null for any field not clearly stated.',
        '2. crop must be "rice" (paddy/bhatta/dhaan), "cotton" (hatti/kapas), or null if not clearly rice or cotton.',
        '3. pest must be copied EXACTLY from the provided approved pest list for that crop when the spoken pest/disease clearly matches one entry (for example, spoken Kannada/Hindi pest names like "ಜಿಗಿ ಹುಳು" / "भूरा फुदका" -> matching Brown plant hopper entry). If the farmer mentions a pest/disease that does NOT clearly match any entry in the list, or says they are unsure, return "other / not sure". If no pest is mentioned at all, return null.',
        "4. plot_acres must be a positive number in acres (convert fractions like half acre -> 0.5, quarter acre -> 0.25, one and a half -> 1.5; if spoken in gunta/guntas, 40 guntas = 1 acre; if spoken in hectares, 1 hectare = 2.471 acres). Return null if not stated.",
        "5. tank_litres must be a positive number in litres for the sprayer tank (e.g. 15, 16, 20). Return null if not stated.",
        "6. transcript must be a short, faithful transcription of what the farmer said (max 200 characters), or empty string if silent/unintelligible.",
    ]
)

VOICE_RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "crop": {
            "type": ["string", "null"],
            "enum": ["rice", "cotton", None],
            "description": 'Spoken crop: "rice", "cotton", or null if not stated.',
        },
        "pest": {
            "type": ["string", "null"],
            "description": 'Exact pest option from the provided list for that crop, "other / not sure", or null if not stated.',
        },
        "plot_acres": {
            "type": ["number", "null"],
            "description": "Plot size in acres, or null if not stated.",
        },
        "tank_litres": {
            "type": ["number", "null"],
            "description": "Sprayer tank capacity in litres, or null if not stated.",
        },
        "transcript": {
            "type": "string",
            "description": "Short transcription of what was spoken.",
        },
    },
    "required": ["crop", "pest", "plot_acres", "tank_litres", "transcript"],
}


def _build_voice_prompt(language: str, pests_by_crop: dict[str, list[str]]) -> str:
    """Constructs the structured extraction prompt including valid approved pests per crop."""
    rice_pests = [p for p in pests_by_crop.get("rice", []) if p != "other / not sure"]
    cotton_pests = [p for p in pests_by_crop.get("cotton", []) if p != "other / not sure"]
    lang_hint = {"en": "English", "kn": "Kannada", "hi": "Hindi"}.get(language, "English")

    return "\n".join(
        [
            f"The farmer's selected app language is {lang_hint} (though they may mix regional words and English).",
            "Extract crop, pest, plot_acres, tank_litres, and a short transcript from this audio clip.",
            "",
            "Valid rice pest options (copy exact string if matched, otherwise 'other / not sure'):",
            json.dumps(rice_pests, ensure_ascii=False),
            "",
            "Valid cotton pest options (copy exact string if matched, otherwise 'other / not sure'):",
            json.dumps(cotton_pests, ensure_ascii=False),
        ]
    )


def normalize_parsed_voice_input(
    raw: Any,
    pests_by_crop: dict[str, list[str]],
) -> dict[str, Any]:
    """
    Deterministically validates and sanitizes structured voice output so only
    approved crops, valid CSV pest strings (or 'other / not sure'), and safe
    numeric plot/tank bounds reach the frontend form.
    """
    if not isinstance(raw, dict):
        raise ValueError("Structured voice response was not a JSON object.")

    raw_crop = raw.get("crop")
    crop: str | None = None
    if isinstance(raw_crop, str):
        cleaned_crop = raw_crop.strip().lower()
        if cleaned_crop in ("rice", "cotton"):
            crop = cleaned_crop

    raw_pest = raw.get("pest")
    pest: str | None = None
    if isinstance(raw_pest, str) and raw_pest.strip():
        norm_pest = normalize_token(raw_pest)
        if norm_pest == "other / not sure":
            pest = "other / not sure"
        else:
            candidate_crops = [crop] if crop else ["rice", "cotton"]
            matched_pest: str | None = None
            matched_crop: str | None = None
            for cand_crop in candidate_crops:
                for allowed in pests_by_crop.get(cand_crop, []):
                    if normalize_token(allowed) == norm_pest:
                        matched_pest = allowed
                        matched_crop = cand_crop
                        break
                if matched_pest:
                    break
            if matched_pest:
                pest = matched_pest
                if crop is None and matched_crop is not None:
                    crop = matched_crop
            else:
                pest = "other / not sure"

    raw_plot = raw.get("plot_acres")
    plot_acres: float | None = None
    if (
        not isinstance(raw_plot, bool)
        and isinstance(raw_plot, (int, float))
        and math.isfinite(raw_plot)
        and 0 < raw_plot <= 10_000
    ):
        plot_acres = round(float(raw_plot), 2)

    raw_tank = raw.get("tank_litres")
    tank_litres: float | None = None
    if (
        not isinstance(raw_tank, bool)
        and isinstance(raw_tank, (int, float))
        and math.isfinite(raw_tank)
        and 0 < raw_tank <= 5_000
    ):
        tank_litres = round(float(raw_tank), 1)

    raw_transcript = raw.get("transcript")
    transcript = raw_transcript.strip()[:200] if isinstance(raw_transcript, str) else ""

    return {
        "crop": crop,
        "pest": pest,
        "plotAcres": plot_acres,
        "tankLitres": tank_litres,
        "transcript": transcript,
    }


def parse_voice_farm_input(
    *,
    config: AppConfig,
    audio_base64: str,
    mime_type: str,
    language: str,
    pests_by_crop: dict[str, list[str]],
) -> dict[str, Any]:
    """
    Sends a farmer's voice recording to gemini-4-hydrogen (Interactions API,
    store=False, structured JSON output) and returns sanitized farm form fields.
    """
    log_function_call(
        "parse_voice_farm_input",
        {
            "model": config.label_model,
            "mimeType": mime_type,
            "language": language,
            "audioBase64": audio_base64,
        },
    )

    user_prompt = _build_voice_prompt(language, pests_by_crop)
    input_payload = [
        {
            "type": "audio",
            "data": audio_base64,
            "mime_type": mime_type,
        },
        {
            "type": "text",
            "text": user_prompt,
        },
    ]

    request_config_log = {
        "store": False,
        "language": language,
        "response_format": "VoiceFarmInputSchema(object)",
    }

    try:
        interaction = create_interaction(
            config,
            {
                "model": config.label_model,
                "store": False,
                "system_instruction": VOICE_SYSTEM_INSTRUCTION,
                "input": input_payload,
                "response_format": VOICE_RESPONSE_SCHEMA,
            },
        )
        json_string = _extract_structured_json_string(interaction)
        parsed = json.loads(json_string)
        normalized = normalize_parsed_voice_input(parsed, pests_by_crop)

        log_gemini_call(
            operation="parse_voice_farm_input",
            model=config.label_model,
            prompt=input_payload,
            config=request_config_log,
            output=normalized,
        )
        return normalized
    except Exception as exc:
        log_gemini_call(
            operation="parse_voice_farm_input",
            model=config.label_model,
            prompt=input_payload,
            config=request_config_log,
            error=str(exc),
        )
        raise
