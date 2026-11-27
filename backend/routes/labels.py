"""
POST /api/read-label: validates the photo, reads it and signs the reading.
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
from backend.core.signer import sign_payload

ALLOWED_IMAGE_MIME_TYPES = {"image/jpeg", "image/png", "image/webp"}
_BASE64_CHARS_RE = re.compile(r"^[A-Za-z0-9+/=\s]+$")

LabelReaderFn = Callable[[AppConfig, str, str], dict[str, Any] | Awaitable[dict[str, Any]]]


def _strip_data_url_prefix(raw: str) -> str:
    comma_idx = raw.find(",")
    if raw.startswith("data:") and comma_idx != -1:
        return raw[comma_idx + 1 :].strip()
    return raw.strip()


def build_router(
    config: AppConfig,
    get_now_ms: Callable[[], int],
    run_label_reader: LabelReaderFn,
) -> APIRouter:
    router = APIRouter()

    @router.post("/api/read-label")
    async def read_label(request: Request) -> JSONResponse:
        body, err_resp = await read_json_body(request, config)
        if err_resp is not None or body is None:
            return err_resp  # type: ignore[return-value]

        log_function_call("POST /api/read-label", {"mimeType": body.get("mimeType")})

        mime_type = body.get("mimeType", "").strip().lower() if isinstance(body.get("mimeType"), str) else ""
        raw_base64 = (
            _strip_data_url_prefix(body["imageBase64"])
            if isinstance(body.get("imageBase64"), str)
            else ""
        )

        if mime_type not in ALLOWED_IMAGE_MIME_TYPES:
            return JSONResponse(
                status_code=400,
                content={
                    "error": "Unsupported image format. Please upload a JPEG, PNG, or WebP photo."
                },
            )

        if not raw_base64 or not _BASE64_CHARS_RE.match(raw_base64):
            return JSONResponse(
                status_code=400,
                content={"error": "Missing or invalid base64 image data."},
            )

        try:
            decoded_bytes = base64.b64decode(raw_base64, validate=False)
        except Exception:
            return JSONResponse(
                status_code=400,
                content={"error": "Missing or invalid base64 image data."},
            )

        if len(decoded_bytes) == 0:
            return JSONResponse(status_code=400, content={"error": "Uploaded image is empty."})

        if len(decoded_bytes) > config.max_upload_bytes:
            return JSONResponse(
                status_code=413,
                content={
                    "error": "Photo exceeds maximum allowed upload size. Please retake or resize the photo."
                },
            )

        try:
            reading = await maybe_await(run_label_reader(config, raw_base64, mime_type))
            signed_reading = sign_payload(
                domain="label-reading",
                payload=reading,
                secret=config.hmac_secret,
                ttl_ms=config.hmac_ttl_ms,
                now_ms=get_now_ms(),
            )
            return JSONResponse(status_code=200, content={"signedReading": signed_reading})
        except Exception as exc:
            message = str(exc) or "Label reading failed."
            log_error("POST /api/read-label failed", {"message": message})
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
                    "error": f"Could not read the label ({message[:140]}). Please try again or ask your agriculture officer."
                },
            )

    return router
