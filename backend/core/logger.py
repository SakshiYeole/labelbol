"""
Structured server logger with automatic redaction of binary media and secrets.
Audits function calls and Gemini API invocations without ever writing image/audio
bytes, API keys, HMAC secrets, or personal identifiers to stdout/stderr.
"""

from __future__ import annotations

import json
import re
import sys
from datetime import datetime, timezone
from typing import Any

SENSITIVE_KEY_PATTERN = re.compile(
    r"^(api[_-]?key|gemini[_-]?api[_-]?key|hmac[_-]?secret|secret|signature|authorization|cookie|ip|client[_-]?ip)$",
    re.IGNORECASE,
)

BINARY_KEY_PATTERN = re.compile(
    r"^(data|image|audio|image[_-]?base64|audio[_-]?base64|inline[_-]?data|wav[_-]?base64)$",
    re.IGNORECASE,
)

BASE64_LIKE_PATTERN = re.compile(r"^[A-Za-z0-9+/=\s]{256,}$")
DATA_URL_PATTERN = re.compile(r"^data:(image|audio|video|application)/[^;]+;base64,", re.IGNORECASE)


def redact_sensitive_data(value: Any, key_name: str = "") -> Any:
    """Recursively scrubs binary media, secrets, and personal identifiers."""
    if value is None:
        return None

    if SENSITIVE_KEY_PATTERN.match(key_name):
        return "[REDACTED_SECRET]"

    if BINARY_KEY_PATTERN.match(key_name):
        if isinstance(value, str):
            return f"[STRIPPED_MEDIA:{len(value)}_chars]"
        if isinstance(value, (bytes, bytearray, memoryview)):
            return f"[STRIPPED_MEDIA:{len(value)}_bytes]"

    if isinstance(value, str):
        if DATA_URL_PATTERN.match(value) or BASE64_LIKE_PATTERN.match(value):
            return f"[STRIPPED_BASE64:{len(value)}_chars]"
        return value

    if isinstance(value, (bytes, bytearray, memoryview)):
        return f"[STRIPPED_BYTES:{len(value)}_bytes]"

    if isinstance(value, (list, tuple)):
        return [redact_sensitive_data(item) for item in value]

    if isinstance(value, dict):
        return {k: redact_sensitive_data(v, str(k)) for k, v in value.items()}

    return value


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")


def log_function_call(fn_name: str, details: dict[str, Any] | None = None) -> None:
    entry: dict[str, Any] = {
        "ts": _now_iso(),
        "event": "fn_call",
        "fn": fn_name,
    }
    if details is not None:
        entry["details"] = redact_sensitive_data(details)
    print(json.dumps(entry, default=str), flush=True)


def log_gemini_call(
    *,
    operation: str,
    model: str,
    prompt: Any,
    config: Any,
    output: Any = None,
    error: str | None = None,
) -> None:
    entry: dict[str, Any] = {
        "ts": _now_iso(),
        "event": "gemini_call",
        "operation": operation,
        "model": model,
        "prompt": redact_sensitive_data(prompt),
        "config": redact_sensitive_data(config),
    }
    if output is not None:
        entry["output"] = redact_sensitive_data(output)
    if error is not None:
        entry["error"] = error
    print(json.dumps(entry, default=str), flush=True)


def log_warn(message: str, details: dict[str, Any] | None = None) -> None:
    entry: dict[str, Any] = {
        "ts": _now_iso(),
        "event": "warn",
        "message": message,
    }
    if details is not None:
        entry["details"] = redact_sensitive_data(details)
    print(json.dumps(entry, default=str), file=sys.stderr, flush=True)


def log_error(message: str, details: dict[str, Any] | None = None) -> None:
    entry: dict[str, Any] = {
        "ts": _now_iso(),
        "event": "error",
        "message": message,
    }
    if details is not None:
        entry["details"] = redact_sensitive_data(details)
    print(json.dumps(entry, default=str), file=sys.stderr, flush=True)
