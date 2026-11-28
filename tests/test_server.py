"""
Server security, rate-limit, redaction, and path-blocking verification suite for LabelBol.
"""

from __future__ import annotations

import json

from fastapi.testclient import TestClient

from backend.app import create_app
from backend.core.config import load_config
from backend.core.logger import redact_sensitive_data
from backend.core.signer import sign_payload, verify_signed_payload

TEST_SECRET = "0123456789abcdef0123456789abcdef-strong-secret"


def test_load_config_defaults() -> None:
    cfg = load_config({})
    assert cfg.per_ip_max_rpm == 60
    assert cfg.instance_max_requests_per_hour == 500
    assert cfg.data_dir == "data"
    assert cfg.is_test_data is False
    assert cfg.enable_decision_check is False
    assert cfg.label_model == "gemini-4-hydrogen"
    assert cfg.decision_model == "gemini-decision-1"
    assert cfg.tts_model == "gemini-3.8-flash-tts"


def test_hmac_signer_valid_tampered_wrong_domain_and_expired() -> None:
    now = 1_700_000_000_000
    signed = sign_payload(
        domain="label-reading",
        payload={"ingredient": "Buprofezin", "strength": 25, "formulation": "SC"},
        secret=TEST_SECRET,
        ttl_ms=60_000,
        now_ms=now,
    )

    ok = verify_signed_payload(
        domain="label-reading",
        envelope=signed,
        secret=TEST_SECRET,
        now_ms=now + 30_000,
    )
    assert ok.valid is True

    tampered = verify_signed_payload(
        domain="label-reading",
        envelope={
            **signed,
            "payload": {"ingredient": "Buprofezin", "strength": 50, "formulation": "SC"},
        },
        secret=TEST_SECRET,
        now_ms=now + 1_000,
    )
    assert tampered.valid is False
    assert tampered.reason == "bad_signature"

    wrong_domain = verify_signed_payload(
        domain="speech-text",
        envelope=signed,
        secret=TEST_SECRET,
        now_ms=now + 1_000,
    )
    assert wrong_domain.valid is False
    assert wrong_domain.reason == "bad_signature"

    expired = verify_signed_payload(
        domain="label-reading",
        envelope=signed,
        secret=TEST_SECRET,
        now_ms=now + 60_001,
    )
    assert expired.valid is False
    assert expired.reason == "expired"


def test_production_requires_hmac_secret_and_refuses_api_when_missing() -> None:
    prod_missing = load_config({"NODE_ENV": "production", "HMAC_SECRET": ""})
    assert prod_missing.is_production is True
    assert prod_missing.hmac_secret == ""

    client = TestClient(create_app(prod_missing))
    health_res = client.get("/api/health")
    assert health_res.status_code == 200
    assert health_res.json()["hmacConfigured"] is False

    meta_res = client.get("/api/metadata")
    assert meta_res.status_code == 503


def test_per_ip_limit_reads_real_cloud_run_xff_hop_and_ignores_spoofed_prefixes() -> None:
    fake_now = [1_000_000]
    cfg = load_config(
        {
            "PER_IP_MAX_RPM": "2",
            "INSTANCE_MAX_REQUESTS": "100",
            "HMAC_SECRET": TEST_SECRET,
        }
    )
    client = TestClient(create_app(cfg, now_fn=lambda: fake_now[0]))

    r1 = client.get("/api/metadata", headers={"X-Forwarded-For": "1.1.1.1, 203.0.113.50"})
    assert r1.status_code == 200

    r2 = client.get("/api/metadata", headers={"X-Forwarded-For": "2.2.2.2, 203.0.113.50"})
    assert r2.status_code == 200

    # 3rd request from real IP 203.0.113.50 within same minute must 429 despite spoofed prefix
    r3 = client.get("/api/metadata", headers={"X-Forwarded-For": "3.3.3.3, 203.0.113.50"})
    assert r3.status_code == 429
    assert r3.json()["errorCode"] == "rate_limited"
    assert r3.json()["retryable"] is True

    # Different real client IP still succeeds
    r_other = client.get("/api/metadata", headers={"X-Forwarded-For": "198.51.100.9"})
    assert r_other.status_code == 200

    # Advance clock past 60s -> original IP allowed again
    fake_now[0] += 61_000
    r_after = client.get("/api/metadata", headers={"X-Forwarded-For": "203.0.113.50"})
    assert r_after.status_code == 200


def test_instance_max_requests_caps_hourly_and_resets_after_one_hour() -> None:
    fake_now = [10_000_000]
    cfg = load_config(
        {
            "PER_IP_MAX_RPM": "50",
            "INSTANCE_MAX_REQUESTS": "3",
            "HMAC_SECRET": TEST_SECRET,
        }
    )
    client = TestClient(create_app(cfg, now_fn=lambda: fake_now[0]))

    for i in range(1, 4):
        res = client.get("/api/metadata", headers={"X-Forwarded-For": f"198.51.100.{i}"})
        assert res.status_code == 200

    capped = client.get("/api/metadata", headers={"X-Forwarded-For": "198.51.100.99"})
    assert capped.status_code == 429

    fake_now[0] += 60 * 60 * 1000
    after_reset = client.get("/api/metadata", headers={"X-Forwarded-For": "198.51.100.99"})
    assert after_reset.status_code == 200


def test_restricted_paths_return_404_and_is_test_data_reflects_data_dir() -> None:
    cfg = load_config({"DATA_DIR": "tests/fixtures", "HMAC_SECRET": TEST_SECRET})
    client = TestClient(create_app(cfg))

    meta = client.get("/api/metadata").json()
    assert meta["isTestData"] is True

    for blocked in [
        "/data/banned.csv",
        "http://testserver//data/banned.csv",
        "/data/photos/sample.jpg",
        "/public/assets/aistudio/paraquat-24sl-sumax_547402db.jpg",
        "/assets/aistudio/paraquat-24sl-sumax_547402db.jpg",
    ]:
        res = client.get(blocked)
        assert res.status_code == 404, f"Expected 404 for {blocked}"


def test_logger_redacts_base64_media_secrets_and_client_ips() -> None:
    fake_base64 = "A" * 400
    scrubbed = redact_sensitive_data(
        {
            "model": "gemini-4-hydrogen",
            "apiKey": "AIzaSecretKeyValue",
            "hmacSecret": TEST_SECRET,
            "clientIp": "203.0.113.50",
            "input": [
                {"type": "image", "data": fake_base64, "mime_type": "image/jpeg"},
                {"type": "text", "text": "Read label"},
            ],
        }
    )

    assert scrubbed["apiKey"] == "[REDACTED_SECRET]"
    assert scrubbed["hmacSecret"] == "[REDACTED_SECRET]"
    assert scrubbed["clientIp"] == "[REDACTED_SECRET]"
    serialized = json.dumps(scrubbed)
    assert fake_base64 not in serialized
    assert "AIzaSecretKeyValue" not in serialized
    assert "203.0.113.50" not in serialized
