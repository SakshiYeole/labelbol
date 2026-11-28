"""
Centralized server configuration for LabelBol.
Single source of truth for Gemini model names, CSV data directory,
production detection on Cloud Run, HMAC signing secret & TTL, readability gate
toggle, upload byte caps, per-IP rate limit, and hourly instance request cap.
"""

from __future__ import annotations

import os
from dataclasses import dataclass
from typing import Mapping

DEV_FALLBACK_HMAC_SECRET = "dev-only-local-hmac-secret-do-not-use-in-production-32b"


@dataclass(frozen=True)
class AppConfig:
    port: int
    is_production: bool
    data_dir: str
    is_test_data: bool
    gemini_api_key: str
    hmac_secret: str
    hmac_ttl_ms: int
    label_model: str
    decision_model: str
    tts_model: str
    enable_decision_check: bool
    per_ip_max_rpm: int
    instance_max_requests_per_hour: int
    max_upload_bytes: int
    max_voice_upload_bytes: int


def parse_positive_int(raw: str | None, default_value: int) -> int:
    """Parses a positive integer environment variable, falling back when unset or invalid."""
    if not raw:
        return default_value
    try:
        parsed = int(raw.strip(), 10)
    except ValueError:
        return default_value
    return parsed if parsed > 0 else default_value


def load_config(env: Mapping[str, str] | None = None) -> AppConfig:
    """Loads application configuration from an environment mapping (defaults to os.environ)."""
    source = os.environ if env is None else env

    node_env = (source.get("APP_ENV") or source.get("NODE_ENV") or "").strip().lower()
    k_service = (source.get("K_SERVICE") or "").strip()
    is_production = node_env == "production" or (
        node_env not in ("development", "test") and bool(k_service)
    )

    data_dir = (source.get("DATA_DIR") or "data").strip() or "data"
    raw_hmac_secret = (source.get("HMAC_SECRET") or "").strip()

    # In production, HMAC_SECRET must come from environment secrets (never fallback).
    hmac_secret = raw_hmac_secret if is_production else (raw_hmac_secret or DEV_FALLBACK_HMAC_SECRET)

    return AppConfig(
        port=parse_positive_int(source.get("PORT"), 8000),
        is_production=is_production,
        data_dir=data_dir,
        is_test_data=data_dir != "data",
        gemini_api_key=(source.get("GEMINI_API_KEY") or "").strip(),
        hmac_secret=hmac_secret,
        hmac_ttl_ms=parse_positive_int(source.get("HMAC_TTL_MS"), 15 * 60 * 1000),
        label_model=(source.get("LABEL_MODEL") or "").strip() or "gemini-4-hydrogen",
        decision_model=(source.get("DECISION_MODEL") or "").strip() or "gemini-decision-1",
        tts_model=(source.get("TTS_MODEL") or "").strip() or "gemini-3.8-flash-tts",
        enable_decision_check=(source.get("ENABLE_DECISION_CHECK") or "false").strip().lower() == "true",
        per_ip_max_rpm=parse_positive_int(source.get("PER_IP_MAX_RPM"), 60),
        instance_max_requests_per_hour=parse_positive_int(source.get("INSTANCE_MAX_REQUESTS"), 500),
        max_upload_bytes=parse_positive_int(source.get("MAX_UPLOAD_BYTES"), 4 * 1024 * 1024),
        max_voice_upload_bytes=parse_positive_int(source.get("MAX_VOICE_UPLOAD_BYTES"), 1 * 1024 * 1024),
    )
