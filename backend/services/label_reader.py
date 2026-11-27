"""
Server-side pesticide bottle label reader using the Gemini Interactions API.
Sends a farmer's bottle label photo to gemini-4-hydrogen with store=False and a
strict structured JSON schema (response_format) to transcribe ONLY the printed
composition text, active ingredients with strength percent, and formulation code.
"""

from __future__ import annotations

import json
import math
from typing import Any

from backend.core.config import AppConfig
from backend.core.logger import log_function_call, log_gemini_call
from backend.services.gemini_client import create_interaction

LABEL_SYSTEM_INSTRUCTION = "\n".join(
    [
        "You transcribe printed pesticide bottle or packet labels for agricultural safety verification.",
        "CRITICAL SAFETY RULES:",
        "1. Read ONLY text that is visibly printed on the label in the supplied image.",
        "2. NEVER guess, infer, complete, or fill in active ingredients, percentages, or formulation codes from memory of a brand name, company logo, or bottle shape.",
        "3. Set is_pesticide_label=false if the image does not show a pesticide container or packet label.",
        "4. Set is_readable=true ONLY when the printed active ingredient name(s), numeric strength percentage(s), and formulation code (such as SC, SL, EC, WP, WG, SP, GR, CG, SG, FS, WS, OD, ZC, EW, SE, CS) are all clearly legible in the image.",
        '5. In composition_text, copy the exact printed active-ingredient / composition line(s) verbatim as printed on the bottle (including ingredient names, numbers, % signs, w/w or w/v if printed, and formulation code). Do not paraphrase or invent text. If unreadable, return an empty string "".',
        '6. In active_ingredients, list each active ingredient printed in composition_text with its English chemical name (without percentage or formulation code) and numeric strength_percent (for example, "Buprofezin 25% SC" -> name: "Buprofezin", strength_percent: 25, formulation_code: "SC"). For combination products, list every active ingredient printed.',
        '7. In formulation_code, return ONLY the uppercase formulation code printed on the label (e.g. "SC", "SL", "EC", "SP", "WG", "WP", "GR", "CG"), or "" if not legible.',
    ]
)

LABEL_USER_PROMPT = (
    "Read the printed composition / active-ingredient text, active ingredients with numeric "
    "strength percentages, and formulation code strictly as printed on this label image."
)

LABEL_RESPONSE_SCHEMA: dict[str, Any] = {
    "type": "object",
    "properties": {
        "is_pesticide_label": {
            "type": "boolean",
            "description": "True only if the photo shows a pesticide container or packet label.",
        },
        "is_readable": {
            "type": "boolean",
            "description": "True only if the active ingredient name(s), strength percentage(s), and formulation code are all clearly legible.",
        },
        "composition_text": {
            "type": "string",
            "description": "Exact verbatim transcription of the printed composition / active-ingredient line(s) visible on the label, or empty string if unreadable.",
        },
        "active_ingredients": {
            "type": "array",
            "description": "Active ingredients explicitly printed in composition_text.",
            "items": {
                "type": "object",
                "properties": {
                    "name": {
                        "type": "string",
                        "description": "English active ingredient chemical name as printed, excluding percentage and formulation code.",
                    },
                    "strength_percent": {
                        "type": "number",
                        "description": "Numeric percentage strength printed for this active ingredient.",
                    },
                },
                "required": ["name", "strength_percent"],
            },
        },
        "formulation_code": {
            "type": "string",
            "description": "Uppercase formulation code printed on the label (e.g. SC, SL, EC, WP, WG, SP, GR, CG), or empty string if unreadable.",
        },
    },
    "required": [
        "is_pesticide_label",
        "is_readable",
        "composition_text",
        "active_ingredients",
        "formulation_code",
    ],
}


def _get_field(obj: Any, name: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(name, default)
    return getattr(obj, name, default)


def _extract_structured_json_string(interaction: Any) -> str:
    # Support SDK response objects with outputs/steps/output_text as well as raw JSON dicts
    outputs = _get_field(interaction, "outputs") or []
    for item in reversed(outputs):
        if _get_field(item, "type") == "text":
            text = _get_field(item, "text")
            if isinstance(text, str) and text.strip():
                return text.strip()

    steps = _get_field(interaction, "steps") or []
    for step in reversed(steps):
        if _get_field(step, "type") == "model_output":
            content = _get_field(step, "content") or []
            for part in content:
                if _get_field(part, "type") == "text":
                    text = _get_field(part, "text")
                    if isinstance(text, str) and text.strip():
                        return text.strip()

    output_text = _get_field(interaction, "output_text")
    if isinstance(output_text, str) and output_text.strip():
        return output_text.strip()

    raise RuntimeError("Gemini label interaction returned no structured text output.")


def _normalize_parsed_label_reading(raw: Any) -> dict[str, Any]:
    if not isinstance(raw, dict):
        raise ValueError("Structured label response was not a JSON object.")

    raw_ingredients = raw.get("active_ingredients")
    ingredients_list = raw_ingredients if isinstance(raw_ingredients, list) else []

    active_ingredients: list[dict[str, Any]] = []
    for item in ingredients_list:
        if not isinstance(item, dict):
            continue
        name = item.get("name").strip() if isinstance(item.get("name"), str) else ""
        strength = item.get("strength_percent")
        if (
            name
            and not isinstance(strength, bool)
            and isinstance(strength, (int, float))
            and math.isfinite(strength)
            and strength > 0
        ):
            active_ingredients.append({"name": name, "strength_percent": strength})

    composition_text = raw.get("composition_text")
    formulation_code = raw.get("formulation_code")

    return {
        "is_pesticide_label": bool(raw.get("is_pesticide_label")),
        "is_readable": bool(raw.get("is_readable")),
        "composition_text": composition_text.strip() if isinstance(composition_text, str) else "",
        "active_ingredients": active_ingredients,
        "formulation_code": formulation_code.strip().upper() if isinstance(formulation_code, str) else "",
    }


def read_label_from_image(
    *,
    config: AppConfig,
    image_base64: str,
    mime_type: str,
) -> dict[str, Any]:
    """Reads a pesticide label image via gemini-4-hydrogen (Interactions API, store=False)."""
    log_function_call(
        "read_label_from_image",
        {
            "model": config.label_model,
            "mimeType": mime_type,
            "imageBase64": image_base64,
        },
    )

    input_payload = [
        {
            "type": "image",
            "data": image_base64,
            "mime_type": mime_type,
        },
        {
            "type": "text",
            "text": LABEL_USER_PROMPT,
        },
    ]

    request_config_log = {
        "store": False,
        "system_instruction": LABEL_SYSTEM_INSTRUCTION,
        "response_format": "LabelReadingSchema(object)",
    }

    try:
        interaction = create_interaction(
            config,
            {
                "model": config.label_model,
                "store": False,
                "system_instruction": LABEL_SYSTEM_INSTRUCTION,
                "input": input_payload,
                "response_format": LABEL_RESPONSE_SCHEMA,
            },
        )
        json_string = _extract_structured_json_string(interaction)
        parsed = json.loads(json_string)
        normalized = _normalize_parsed_label_reading(parsed)

        log_gemini_call(
            operation="read_label_from_image",
            model=config.label_model,
            prompt=input_payload,
            config=request_config_log,
            output=normalized,
        )
        return normalized
    except Exception as exc:
        log_gemini_call(
            operation="read_label_from_image",
            model=config.label_model,
            prompt=input_payload,
            config=request_config_log,
            error=str(exc),
        )
        raise
