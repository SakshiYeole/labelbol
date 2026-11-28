"""
Centralized upstream Gemini and API error classifier for LabelBol.
Use cases: Converts raw google-genai SDK / HTTP exceptions into consistent,
plain-language JSON responses ({ error, errorCode, retryable }) with accurate
HTTP status codes, identifies transient 503/timeout failures eligible for
automatic retry, and ensures raw SDK traces or credentials never leak to users.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

from fastapi.responses import JSONResponse

GeminiOperation = Literal["read_label", "parse_voice", "speak"]


@dataclass(frozen=True)
class ClassifiedApiError:
    status_code: int
    error_code: str
    message: str
    retryable: bool

    def to_json_response(self) -> JSONResponse:
        """Serializes this classified error into a consistent API JSONResponse."""
        return JSONResponse(
            status_code=self.status_code,
            content={
                "error": self.message,
                "errorCode": self.error_code,
                "retryable": self.retryable,
            },
        )


def _extract_status_code(exc: Exception) -> int | None:
    """Best-effort extraction of an HTTP status code from SDK or httpx exceptions."""
    for attr in ("status_code", "code"):
        raw = getattr(exc, attr, None)
        if isinstance(raw, int) and 100 <= raw <= 599:
            return raw
    response = getattr(exc, "response", None)
    if response is not None:
        raw_resp_code = getattr(response, "status_code", None)
        if isinstance(raw_resp_code, int) and 100 <= raw_resp_code <= 599:
            return raw_resp_code
    return None


def is_transient_gemini_error(exc: Exception) -> bool:
    """
    Returns True when an upstream Gemini error is likely transient (such as 503
    service_unavailable / high demand, 504 deadline exceeded, or network timeout)
    and safe to retry briefly with backoff.
    """
    status = _extract_status_code(exc)
    if status in (500, 502, 503, 504):
        return True
    if status in (400, 401, 403, 404, 429):
        return False

    msg = str(exc).lower()
    exc_name = type(exc).__name__.lower()

    if any(
        token in msg
        for token in (
            "gemini_api_key is not configured",
            "api_key_invalid",
            "permission_denied",
            "unauthenticated",
            "resource_exhausted",
            "quota",
            "not_found",
            "invalid_argument",
        )
    ):
        return False

    if any(
        token in msg
        for token in (
            "error code: 503",
            "service_unavailable",
            "high demand",
            "overloaded",
            "temporarily unavailable",
            "error code: 504",
            "deadline_exceeded",
            "timed out",
            "timeout",
            "connection reset",
            "temporarily failed",
        )
    ):
        return True

    return any(
        token in exc_name
        for token in ("timeout", "connecterror", "remoteprotocolerror", "networkerror")
    )


def classify_gemini_error(
    exc: Exception,
    *,
    operation: GeminiOperation,
) -> ClassifiedApiError:
    """Maps a Gemini/network exception into a clear, safe user-facing API error."""
    status = _extract_status_code(exc)
    msg = str(exc)
    lower = msg.lower()
    exc_name = type(exc).__name__.lower()

    # 1. Server credential / permission configuration failures (non-retryable)
    if (
        status in (401, 403)
        or "gemini_api_key is not configured" in lower
        or "api_key_invalid" in lower
        or "permission_denied" in lower
        or "unauthenticated" in lower
        or "invalid api key" in lower
    ):
        return ClassifiedApiError(
            status_code=503,
            error_code="config_error",
            message="Server AI credentials are missing or invalid. Please check server environment secrets.",
            retryable=False,
        )

    # 2. Upstream Gemini 503 / high demand / overloaded (retryable)
    if (
        status == 503
        or "error code: 503" in lower
        or "service_unavailable" in lower
        or "high demand" in lower
        or "overloaded" in lower
        or "temporarily unavailable" in lower
    ):
        return ClassifiedApiError(
            status_code=503,
            error_code="service_busy",
            message="AI service is temporarily busy due to high demand. Please wait a few seconds and tap Retry.",
            retryable=True,
        )

    # 3. Upstream Gemini 429 / quota / rate limit (retryable after brief wait)
    if (
        status == 429
        or "error code: 429" in lower
        or "resource_exhausted" in lower
        or "rate limit" in lower
        or "quota" in lower
    ):
        return ClassifiedApiError(
            status_code=429,
            error_code="quota_exceeded",
            message="AI service request limit was reached. Please wait a moment and tap Retry.",
            retryable=True,
        )

    # 4. Upstream timeout or connection drop (retryable)
    if (
        status == 504
        or "error code: 504" in lower
        or "deadline_exceeded" in lower
        or "timed out" in lower
        or "timeout" in lower
        or any(tok in exc_name for tok in ("timeout", "connecterror", "remoteprotocolerror"))
    ):
        return ClassifiedApiError(
            status_code=504,
            error_code="upstream_timeout",
            message="AI service took too long to respond. Please check your connection and tap Retry.",
            retryable=True,
        )

    # 5. Model name missing / unavailable (non-retryable)
    if status == 404 or "error code: 404" in lower or "not_found" in lower or "model not found" in lower:
        return ClassifiedApiError(
            status_code=502,
            error_code="model_unavailable",
            message="The configured AI model is currently unavailable on the server.",
            retryable=False,
        )

    # 6. Invalid media / bad request rejected by Gemini (non-retryable)
    if status == 400 or "error code: 400" in lower or "invalid_argument" in lower:
        if operation == "read_label":
            detail = "This photo could not be processed. Please retake a clear JPEG, PNG, or WebP photo."
        elif operation == "parse_voice":
            detail = "This voice recording format could not be processed. Please speak again or fill the form below."
        else:
            detail = "Audio could not be generated for this text. Please read the guidance shown on screen."
        return ClassifiedApiError(
            status_code=400,
            error_code="invalid_media",
            message=detail,
            retryable=False,
        )

    # 7. Generic upstream failure (retryable)
    if operation == "read_label":
        fallback = "Could not read the bottle label due to a temporary AI service error. Please tap Retry or ask your agriculture officer."
    elif operation == "parse_voice":
        fallback = "Could not process the voice recording right now. Please tap Retry or fill the form below."
    else:
        fallback = "Audio playback is temporarily unavailable due to an AI service error. Please tap Retry or read the guidance shown on screen."

    return ClassifiedApiError(
        status_code=502,
        error_code="upstream_error",
        message=fallback,
        retryable=True,
    )
