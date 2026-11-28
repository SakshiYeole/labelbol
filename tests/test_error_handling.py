"""
Automated tests for centralized Gemini error classification, transient 503/timeout
retry logic, consistent route error JSON ({ error, errorCode, retryable }), and
global unhandled exception handling. Runs offline without modifying data/.
"""

from __future__ import annotations

import base64
from typing import Any
from unittest.mock import patch

from fastapi.testclient import TestClient

from backend.app import create_app
from backend.core.config import load_config
from backend.core.signer import sign_payload
from backend.services.gemini_client import create_interaction
from backend.services.gemini_errors import classify_gemini_error, is_transient_gemini_error

SAMPLE_BYTES_B64 = base64.b64encode(b"fake-media-bytes").decode("ascii")
HIGH_DEMAND_503_MSG = (
    "Error code: 503 - {'error': {'message': 'gemini-4-hydrogen is currently experiencing "
    "high demand, spikes in demand are usually temporary. Please try again later.', "
    "'code': 'service_unavailable'}}"
)


def _test_config():
    return load_config(
        {
            "APP_ENV": "test",
            "DATA_DIR": "tests/fixtures",
            "GEMINI_API_KEY": "test-dummy-key",
            "HMAC_SECRET": "test-hmac-secret-at-least-32-characters-long",
        }
    )


def test_classify_gemini_503_high_demand():
    """Classifies upstream 503 high-demand spikes as retryable 503 service_busy."""
    err = RuntimeError(HIGH_DEMAND_503_MSG)
    assert is_transient_gemini_error(err) is True

    classified = classify_gemini_error(err, operation="read_label")
    assert classified.status_code == 503
    assert classified.error_code == "service_busy"
    assert classified.retryable is True
    assert "busy" in classified.message.lower()
    assert "gemini-4-hydrogen" not in classified.message


def test_classify_gemini_quota_timeout_auth_and_bad_request():
    """Maps 429 quota, 504 timeout, invalid API key, 404 model, and 400 media cleanly."""
    quota = classify_gemini_error(RuntimeError("429 RESOURCE_EXHAUSTED: quota exceeded"), operation="speak")
    assert quota.status_code == 429
    assert quota.error_code == "quota_exceeded"
    assert quota.retryable is True

    timeout = classify_gemini_error(TimeoutError("ReadTimeout while waiting"), operation="parse_voice")
    assert timeout.status_code == 504
    assert timeout.error_code == "upstream_timeout"
    assert timeout.retryable is True
    assert is_transient_gemini_error(TimeoutError("ReadTimeout")) is True

    auth = classify_gemini_error(RuntimeError("PERMISSION_DENIED: API_KEY_INVALID"), operation="read_label")
    assert auth.status_code == 503
    assert auth.error_code == "config_error"
    assert auth.retryable is False
    assert is_transient_gemini_error(RuntimeError("API_KEY_INVALID")) is False

    missing_model = classify_gemini_error(RuntimeError("Error code: 404 - NOT_FOUND"), operation="read_label")
    assert missing_model.status_code == 502
    assert missing_model.error_code == "model_unavailable"
    assert missing_model.retryable is False

    bad_media = classify_gemini_error(RuntimeError("Error code: 400 INVALID_ARGUMENT"), operation="read_label")
    assert bad_media.status_code == 400
    assert bad_media.error_code == "invalid_media"
    assert bad_media.retryable is False


def test_create_interaction_retries_transient_503_and_recovers():
    """Retries transient 503 high-demand errors with backoff and returns on recovery."""
    config = _test_config()
    attempts = {"count": 0}
    sleeps: list[float] = []

    def flaky_invoke(_cfg: Any, _payload: dict[str, Any], _api_version: str | None) -> dict[str, Any]:
        attempts["count"] += 1
        if attempts["count"] < 3:
            raise RuntimeError(HIGH_DEMAND_503_MSG)
        return {"ok": True}

    with patch("backend.services.gemini_client._invoke_interaction_once", side_effect=flaky_invoke):
        result = create_interaction(config, {"model": "gemini-4-hydrogen"}, sleep_fn=sleeps.append)

    assert result == {"ok": True}
    assert attempts["count"] == 3
    assert sleeps == [1.0, 2.5]


def test_create_interaction_does_not_retry_auth_errors():
    """Fails immediately without sleeping when API key/permission error occurs."""
    config = _test_config()
    attempts = {"count": 0}
    sleeps: list[float] = []

    def bad_auth(_cfg: Any, _payload: dict[str, Any], _api_version: str | None) -> dict[str, Any]:
        attempts["count"] += 1
        raise RuntimeError("API_KEY_INVALID")

    with patch("backend.services.gemini_client._invoke_interaction_once", side_effect=bad_auth):
        try:
            create_interaction(config, {"model": "gemini-4-hydrogen"}, sleep_fn=sleeps.append)
            assert False, "Expected RuntimeError to be raised"
        except RuntimeError as exc:
            assert "API_KEY_INVALID" in str(exc)

    assert attempts["count"] == 1
    assert sleeps == []


def test_all_gemini_routes_return_structured_503_on_high_demand():
    """Verifies /api/read-label, /api/parse-voice, and /api/speak return consistent 503 JSON."""
    config = _test_config()
    fixed_now = 1_700_000_000_000

    def fail_503(*_args: Any, **_kwargs: Any) -> Any:
        raise RuntimeError(HIGH_DEMAND_503_MSG)

    app = create_app(
        config,
        now_fn=lambda: fixed_now,
        label_reader_fn=fail_503,
        voice_parser_fn=fail_503,
        tts_synthesizer_fn=fail_503,
    )
    client = TestClient(app)

    # 1. /api/read-label
    res_label = client.post(
        "/api/read-label",
        json={"imageBase64": SAMPLE_BYTES_B64, "mimeType": "image/jpeg"},
    )
    assert res_label.status_code == 503
    body_label = res_label.json()
    assert body_label["errorCode"] == "service_busy"
    assert body_label["retryable"] is True
    assert "high demand" in body_label["error"].lower()

    # 2. /api/parse-voice
    res_voice = client.post(
        "/api/parse-voice",
        json={"audioBase64": SAMPLE_BYTES_B64, "mimeType": "audio/webm", "language": "en"},
    )
    assert res_voice.status_code == 503
    body_voice = res_voice.json()
    assert body_voice["errorCode"] == "service_busy"
    assert body_voice["retryable"] is True

    # 3. /api/speak
    signed_speech = sign_payload(
        domain="speech-text",
        payload={"text": "Ask your agriculture officer.", "language": "en", "needsNativeSpeakerReview": False},
        secret=config.hmac_secret,
        ttl_ms=config.hmac_ttl_ms,
        now_ms=fixed_now,
    )
    res_speak = client.post("/api/speak", json={"signedSpeech": signed_speech})
    assert res_speak.status_code == 503
    body_speak = res_speak.json()
    assert body_speak["errorCode"] == "service_busy"
    assert body_speak["retryable"] is True


def test_unhandled_exception_returns_structured_json_500(monkeypatch):
    """Verifies unexpected server errors return structured JSON 500 instead of plain text."""
    from backend.routes import health as health_route

    config = _test_config()
    app = create_app(config)

    def _boom(_data_dir: str) -> Any:
        raise ZeroDivisionError("boom")

    monkeypatch.setattr(health_route, "load_csv_dataset", _boom)

    client = TestClient(app, raise_server_exceptions=False)
    res = client.get("/api/metadata")
    assert res.status_code == 500
    assert "application/json" in res.headers.get("content-type", "")
    body = res.json()
    assert body["errorCode"] == "internal_error"
    assert body["retryable"] is True
    assert "Unexpected server error" in body["error"]
