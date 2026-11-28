"""
Shared server-side Google GenAI client factory for LabelBol.
Initializes google-genai SDK clients strictly on the Python server using
GEMINI_API_KEY (never exposed to browser code or logs).
"""

from __future__ import annotations

import time
from typing import Any, Callable

from google import genai
from google.genai import types

from backend.core.config import AppConfig
from backend.core.logger import log_function_call, log_warn
from backend.services.gemini_errors import is_transient_gemini_error

MAX_TRANSIENT_RETRIES = 3
RETRY_BACKOFF_SECONDS: tuple[float, ...] = (1.0, 2.5)

_cached_interactions_client: tuple[str, genai.Client] | None = None
_cached_decisions_client: tuple[str, genai.Client] | None = None


def get_interactions_client(config: AppConfig) -> genai.Client:
    """Returns a configured google.genai.Client for Interactions API calls."""
    global _cached_interactions_client
    log_function_call("get_interactions_client", {"hasApiKey": bool(config.gemini_api_key)})

    if not config.gemini_api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured on the server.")

    if _cached_interactions_client and _cached_interactions_client[0] == config.gemini_api_key:
        return _cached_interactions_client[1]

    client = genai.Client(
        api_key=config.gemini_api_key,
        http_options=types.HttpOptions(headers={"User-Agent": "aistudio-build"}),
    )
    _cached_interactions_client = (config.gemini_api_key, client)
    return client


def get_decisions_client(config: AppConfig) -> genai.Client:
    """Returns a configured google.genai.Client targeting v1beta for Decisions API."""
    global _cached_decisions_client
    log_function_call("get_decisions_client", {"hasApiKey": bool(config.gemini_api_key)})

    if not config.gemini_api_key:
        raise RuntimeError("GEMINI_API_KEY is not configured on the server.")

    if _cached_decisions_client and _cached_decisions_client[0] == config.gemini_api_key:
        return _cached_decisions_client[1]

    client = genai.Client(
        api_key=config.gemini_api_key,
        http_options=types.HttpOptions(
            api_version="v1beta",
            headers={"User-Agent": "aistudio-build"},
        ),
    )
    _cached_decisions_client = (config.gemini_api_key, client)
    return client


def _invoke_interaction_once(
    config: AppConfig,
    enforced_payload: dict[str, Any],
    api_version: str | None,
) -> Any:
    """Executes a single Gemini Interactions API call via SDK or REST fallback."""
    client = get_interactions_client(config)
    interactions_api = getattr(client, "interactions", None)
    if interactions_api is not None and hasattr(interactions_api, "create"):
        if api_version is not None:
            return interactions_api.create(api_version=api_version, **enforced_payload)
        return interactions_api.create(**enforced_payload)

    # Fallback: direct Interactions REST call with store=False
    import httpx

    version = api_version or "v1beta"
    resp = httpx.post(
        f"https://generativelanguage.googleapis.com/{version}/interactions",
        headers={
            "x-goog-api-key": config.gemini_api_key,
            "Content-Type": "application/json",
            "User-Agent": "aistudio-build",
        },
        json=enforced_payload,
        timeout=60.0,
    )
    resp.raise_for_status()
    return resp.json()


def create_interaction(
    config: AppConfig,
    payload: dict[str, Any],
    *,
    api_version: str | None = None,
    sleep_fn: Callable[[float], None] = time.sleep,
) -> Any:
    """
    Invokes the Gemini Interactions API with store=False enforced and automatic
    short backoff retries (up to 3 attempts) on transient 503/timeout failures.
    """
    enforced_payload = {**payload, "store": False}
    last_exc: Exception | None = None

    for attempt in range(1, MAX_TRANSIENT_RETRIES + 1):
        try:
            return _invoke_interaction_once(config, enforced_payload, api_version)
        except Exception as exc:
            last_exc = exc
            if attempt >= MAX_TRANSIENT_RETRIES or not is_transient_gemini_error(exc):
                raise
            delay = RETRY_BACKOFF_SECONDS[min(attempt - 1, len(RETRY_BACKOFF_SECONDS) - 1)]
            log_warn(
                "Retrying transient Gemini Interactions error",
                {
                    "attempt": attempt,
                    "maxAttempts": MAX_TRANSIENT_RETRIES,
                    "delaySec": delay,
                    "model": enforced_payload.get("model"),
                    "errorType": type(exc).__name__,
                },
            )
            sleep_fn(delay)

    assert last_exc is not None
    raise last_exc
