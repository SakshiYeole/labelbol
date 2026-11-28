"""
POST /api/parse-voice: validates recorded phone audio, parses spoken farm
parameters (crop, pest, plot acres, tank litres) via gemini-4-hydrogen, and
returns sanitized form values for farmer review.
"""

from __future__ import annotations

import base64
import re
from typing import Any, Awaitable, Callable

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from backend.core.config import AppConfig
from backend.core.logger import log_error, log_function_call
from backend.core.request_guards import maybe_await, read_json_body
from backend.services.csv_loader import list_pests_by_crop, load_csv_dataset

# Map browser/phone MediaRecorder MIME variants to clean Gemini-compatible MIME types
AUDIO_MIME_ALIASES: dict[str, str] = {
    "audio/webm": "audio/webm",
    "audio/mp4": "audio/mp4",
    "audio/m4a": "audio/mp4",
    "audio/x-m4a": "audio/mp4",
    "audio/aac": "audio/aac",
    "audio/ogg": "audio/ogg",
    "audio/wav": "audio/wav",
    "audio/x-wav": "audio/wav",
    "audio/mpeg": "audio/mpeg",
    "audio/mp3": "audio/mpeg",
}

_BASE64_CHARS_RE = re.compile(r"^[A-Za-z0-9+/=\s]+$")

VoiceParserFn = Callable[
    [AppConfig, str, str, str, dict[str, list[str]]],
    dict[str, Any] | Awaitable[dict[str, Any]],
]


def normalize_audio_mime_type(raw_mime: str) -> str | None:
    """Strips codec parameters (e.g. ';codecs=opus') and maps known phone MIME aliases."""
    if not raw_mime:
        return None
    base_mime = raw_mime.split(";", 1)[0].strip().lower()
    return AUDIO_MIME_ALIASES.get(base_mime)


def _strip_data_url_prefix(raw: str) -> str:
    """Removes a leading data URL prefix if present and trims whitespace."""
    comma_idx = raw.find(",")
    if raw.startswith("data:") and comma_idx != -1:
        return raw[comma_idx + 1 :].strip()
    return raw.strip()


def build_router(
    config: AppConfig,
    run_voice_parser: VoiceParserFn,
) -> APIRouter:
    """Builds the FastAPI router for POST /api/parse-voice."""
    router = APIRouter()

    @router.post("/api/parse-voice")
    async def parse_voice(request: Request) -> JSONResponse:
        body, err_resp = await read_json_body(request, config)
        if err_resp is not None or body is None:
            return err_resp  # type: ignore[return-value]

        raw_mime = body.get("mimeType", "") if isinstance(body.get("mimeType"), str) else ""
        language = body.get("language", "en") if isinstance(body.get("language"), str) else "en"
        if language not in ("en", "kn", "hi"):
            language = "en"

        log_function_call("POST /api/parse-voice", {"mimeType": raw_mime, "language": language})

        normalized_mime = normalize_audio_mime_type(raw_mime)
        if normalized_mime is None:
            return JSONResponse(
                status_code=400,
                content={
                    "error": "Unsupported audio format. Please record again or enter the details in the form."
                },
            )

        raw_base64 = (
            _strip_data_url_prefix(body["audioBase64"])
            if isinstance(body.get("audioBase64"), str)
            else ""
        )

        if not raw_base64 or not _BASE64_CHARS_RE.match(raw_base64):
            return JSONResponse(
                status_code=400,
                content={"error": "Missing or invalid base64 audio data."},
            )

        try:
            decoded_bytes = base64.b64decode(raw_base64, validate=False)
        except Exception:
            return JSONResponse(
                status_code=400,
                content={"error": "Missing or invalid base64 audio data."},
            )

        if len(decoded_bytes) == 0:
            return JSONResponse(status_code=400, content={"error": "Recorded audio is empty."})

        if len(decoded_bytes) > config.max_voice_upload_bytes:
            return JSONResponse(
                status_code=413,
                content={
                    "error": "Voice recording is too long. Please keep it under 15 seconds."
                },
            )

        dataset = load_csv_dataset(config.data_dir)
        pests_by_crop = list_pests_by_crop(dataset.approved_rows)

        try:
            parsed = await maybe_await(
                run_voice_parser(config, raw_base64, normalized_mime, language, pests_by_crop)
            )
            return JSONResponse(status_code=200, content={"parsed": parsed})
        except Exception as exc:
            message = str(exc) or "Voice parsing failed."
            log_error("POST /api/parse-voice failed", {"message": message})
            if (
                "GEMINI_API_KEY is not configured" in message
                or "API_KEY_INVALID" in message
                or "PERMISSION_DENIED" in message
            ):
                return JSONResponse(
                    status_code=503,
                    content={
                        "error": "GEMINI_API_KEY is missing or invalid on the server. Please check environment secrets."
                    },
                )
            return JSONResponse(
                status_code=502,
                content={
                    "error": "Could not understand the recording. Please try speaking again or fill the form below."
                },
            )

    return router
