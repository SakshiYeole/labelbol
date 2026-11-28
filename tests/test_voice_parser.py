"""
Tests for POST /api/parse-voice, phone audio MIME normalization, upload byte
limits, deterministic pest/bounds sanitization, and audio log redaction.
"""

from __future__ import annotations

import base64

from fastapi.testclient import TestClient

from backend.app import create_app
from backend.core.config import load_config
from backend.core.logger import redact_sensitive_data
from backend.routes.voice import normalize_audio_mime_type
from backend.services.voice_parser import normalize_parsed_voice_input

TEST_SECRET = "0123456789abcdef0123456789abcdef-strong-secret"


def test_phone_audio_mime_normalization() -> None:
    """Verifies Android Chrome, iOS Safari, and Firefox MediaRecorder MIME strings."""
    assert normalize_audio_mime_type("audio/webm;codecs=opus") == "audio/webm"
    assert normalize_audio_mime_type("audio/mp4;codecs=mp4a.40.2") == "audio/mp4"
    assert normalize_audio_mime_type("audio/x-m4a") == "audio/mp4"
    assert normalize_audio_mime_type("audio/ogg; codecs=opus") == "audio/ogg"
    assert normalize_audio_mime_type("audio/wav") == "audio/wav"
    assert normalize_audio_mime_type("video/mp4") is None
    assert normalize_audio_mime_type("application/octet-stream") is None


def test_normalize_parsed_voice_input_enforces_csv_pests_and_bounds() -> None:
    """Ensures hallucinated pests fall back to 'other / not sure' and invalid numbers drop."""
    pests = {
        "rice": ["Brown plant hopper", "Stem borer", "other / not sure"],
        "cotton": ["Whitefly", "other / not sure"],
    }

    # Exact case-insensitive match resolves to canonical CSV string
    clean = normalize_parsed_voice_input(
        {
            "crop": "Rice",
            "pest": "brown plant hopper",
            "plot_acres": 2.5,
            "tank_litres": 16,
            "transcript": "2.5 acres rice brown plant hopper 16 litre tank",
        },
        pests,
    )
    assert clean == {
        "crop": "rice",
        "pest": "Brown plant hopper",
        "plotAcres": 2.5,
        "tankLitres": 16.0,
        "transcript": "2.5 acres rice brown plant hopper 16 litre tank",
    }

    # Unknown/invented pest becomes 'other / not sure'; out-of-range numbers become None
    sanitized = normalize_parsed_voice_input(
        {
            "crop": "wheat",
            "pest": "Imaginary Super Bug",
            "plot_acres": -5,
            "tank_litres": 99999,
            "transcript": "wheat imaginary bug",
        },
        pests,
    )
    assert sanitized["crop"] is None
    assert sanitized["pest"] == "other / not sure"
    assert sanitized["plotAcres"] is None
    assert sanitized["tankLitres"] is None


def test_parse_voice_endpoint_accepts_valid_audio_and_rejects_bad_or_large() -> None:
    """Checks 200 success, 400 unsupported MIME, and 413 oversized voice upload."""
    captured: dict[str, object] = {}

    def fake_voice_parser(cfg, audio_b64, mime, language, pests_by_crop):
        captured["mime"] = mime
        captured["language"] = language
        captured["has_rice_pests"] = "rice" in pests_by_crop
        return {
            "crop": "rice",
            "pest": "Brown plant hopper",
            "plotAcres": 2,
            "tankLitres": 15,
            "transcript": "2 acres rice brown plant hopper 15 litre",
        }

    cfg = load_config(
        {
            "DATA_DIR": "tests/fixtures",
            "HMAC_SECRET": TEST_SECRET,
            "MAX_VOICE_UPLOAD_BYTES": "1024",
        }
    )
    client = TestClient(create_app(cfg, voice_parser_fn=fake_voice_parser))

    small_b64 = base64.b64encode(b"fake-opus-audio-bytes").decode("ascii")
    ok_res = client.post(
        "/api/parse-voice",
        json={
            "audioBase64": small_b64,
            "mimeType": "audio/webm;codecs=opus",
            "language": "kn",
        },
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["parsed"]["crop"] == "rice"
    assert captured == {"mime": "audio/webm", "language": "kn", "has_rice_pests": True}

    bad_mime = client.post(
        "/api/parse-voice",
        json={"audioBase64": small_b64, "mimeType": "text/plain", "language": "en"},
    )
    assert bad_mime.status_code == 400

    oversized_b64 = base64.b64encode(b"x" * 2048).decode("ascii")
    too_big = client.post(
        "/api/parse-voice",
        json={
            "audioBase64": oversized_b64,
            "mimeType": "audio/mp4",
            "language": "hi",
        },
    )
    assert too_big.status_code == 413


def test_logger_redacts_audio_base64_payloads() -> None:
    """Verifies recorded voice base64 bytes are stripped from structured audit logs."""
    redacted = redact_sensitive_data(
        {"mimeType": "audio/webm", "audioBase64": "QUJD" * 100}
    )
    assert redacted["mimeType"] == "audio/webm"
    assert str(redacted["audioBase64"]).startswith("[STRIPPED_MEDIA:")
