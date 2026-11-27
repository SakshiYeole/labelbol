"""
Domain-separated HMAC-SHA256 signing and verification with expiry.
1. /api/read-label signs extracted label readings so /api/calculate-dose
   rejects any unsigned, edited, or expired reading.
2. Server-generated template strings are signed so /api/speak synthesizes
   only server-generated text and rejects arbitrary client input.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import math
import re
import time
from dataclasses import dataclass
from typing import Any, Literal

from backend.core.logger import log_function_call, log_warn

SignatureDomain = Literal["label-reading", "speech-text"]
MIN_HMAC_SECRET_LENGTH = 32
_HEX_64_RE = re.compile(r"^[0-9a-f]{64}$", re.IGNORECASE)


@dataclass(frozen=True)
class VerificationResult:
    valid: bool
    reason: Literal["missing_secret", "malformed", "expired", "bad_signature"] | None = None


def is_hmac_secret_valid(secret: str | None) -> bool:
    return isinstance(secret, str) and len(secret.strip()) >= MIN_HMAC_SECRET_LENGTH


def canonical_json(value: Any) -> str:
    """Deterministically serializes JSON values with sorted keys and compact separators."""
    return json.dumps(value, sort_keys=True, separators=(",", ":"), ensure_ascii=False)


def _compute_digest(domain: SignatureDomain, payload: Any, expires_at: int, secret: str) -> bytes:
    message = f"{domain}:{expires_at}:{canonical_json(payload)}"
    return hmac.new(secret.encode("utf-8"), message.encode("utf-8"), hashlib.sha256).digest()


def sign_payload(
    *,
    domain: SignatureDomain,
    payload: Any,
    secret: str,
    ttl_ms: int,
    now_ms: int | None = None,
) -> dict[str, Any]:
    log_function_call("sign_payload", {"domain": domain, "ttlMs": ttl_ms})
    if not is_hmac_secret_valid(secret):
        raise ValueError("HMAC_SECRET must be set and at least 32 characters long.")

    now = int(time.time() * 1000) if now_ms is None else int(now_ms)
    expires_at = now + int(ttl_ms)
    signature = _compute_digest(domain, payload, expires_at, secret).hex()

    return {
        "payload": payload,
        "expiresAt": expires_at,
        "signature": signature,
    }


def verify_signed_payload(
    *,
    domain: SignatureDomain,
    envelope: Any,
    secret: str,
    now_ms: int | None = None,
) -> VerificationResult:
    log_function_call("verify_signed_payload", {"domain": domain})

    if not is_hmac_secret_valid(secret):
        log_warn("HMAC secret missing or too short during verification", {"domain": domain})
        return VerificationResult(valid=False, reason="missing_secret")

    if not isinstance(envelope, dict):
        return VerificationResult(valid=False, reason="malformed")

    if "payload" not in envelope or envelope["payload"] is None:
        return VerificationResult(valid=False, reason="malformed")

    expires_at = envelope.get("expiresAt")
    signature = envelope.get("signature")
    if (
        isinstance(expires_at, bool)
        or not isinstance(expires_at, (int, float))
        or not math.isfinite(expires_at)
        or not isinstance(signature, str)
        or not _HEX_64_RE.match(signature)
    ):
        return VerificationResult(valid=False, reason="malformed")

    expected_buf = _compute_digest(domain, envelope["payload"], int(expires_at), secret)
    provided_buf = bytes.fromhex(signature)

    if not hmac.compare_digest(expected_buf, provided_buf):
        log_warn("Rejected invalid HMAC signature", {"domain": domain})
        return VerificationResult(valid=False, reason="bad_signature")

    now = int(time.time() * 1000) if now_ms is None else int(now_ms)
    if now > expires_at:
        log_warn("Rejected expired HMAC payload", {"domain": domain})
        return VerificationResult(valid=False, reason="expired")

    return VerificationResult(valid=True)
