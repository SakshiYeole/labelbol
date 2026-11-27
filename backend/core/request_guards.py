"""
Request-level guards for the FastAPI app: blocked static paths, upload size
limit, rate limits, the production HMAC_SECRET gate and safe JSON body reading.
"""

from __future__ import annotations

import json
import math
from typing import Any

from fastapi import FastAPI, Request
from fastapi.responses import JSONResponse, Response

from backend.core.config import AppConfig
from backend.core.logger import log_error, log_warn
from backend.core.rate_limiter import RateLimiter
from backend.core.signer import is_hmac_secret_valid


def json_body_limit_bytes(config: AppConfig) -> int:
    """Largest accepted request body, allowing for base64 and JSON overhead."""
    return math.ceil(config.max_upload_bytes * 1.45) + 8192


async def maybe_await(value: Any) -> Any:
    """Awaits the value if it is awaitable, so injected functions may be sync or async."""
    if hasattr(value, "__await__"):
        return await value
    return value


def register_security_middleware(app: FastAPI, config: AppConfig, rate_limiter: RateLimiter) -> None:
    """Adds the path, size, rate-limit and HMAC_SECRET checks to every request."""
    body_limit_bytes = json_body_limit_bytes(config)

    @app.middleware("http")
    async def security_and_rate_limit_middleware(request: Request, call_next: Any) -> Response:
        normalized_path = request.url.path.lower()

        # 1. Hard block restricted paths
        if (
            normalized_path == "/data"
            or normalized_path.startswith("/data/")
            or normalized_path == "/public"
            or normalized_path.startswith("/public/")
            or normalized_path.startswith("/assets/aistudio/")
        ):
            log_warn("Blocked restricted static path access", {"path": request.url.path})
            return JSONResponse(status_code=404, content={"error": "Not found"})

        # 2. Enforce JSON request body size limit before reading
        content_length_hdr = request.headers.get("content-length")
        if content_length_hdr:
            try:
                if int(content_length_hdr) > body_limit_bytes:
                    log_warn("Rejected oversized request body", {"maxUploadBytes": config.max_upload_bytes})
                    return JSONResponse(
                        status_code=413,
                        content={
                            "error": "Uploaded file is too large. Please take a closer photo and try again."
                        },
                    )
            except ValueError:
                pass

        # 3. Rate limit & production HMAC gate on all /api/* except /api/health
        if normalized_path.startswith("/api/") and normalized_path != "/api/health":
            limited_resp = rate_limiter.check_request(request)
            if limited_resp is not None:
                return limited_resp

            if config.is_production and not is_hmac_secret_valid(config.hmac_secret):
                log_error("Refusing API request because HMAC_SECRET is missing in production")
                return JSONResponse(
                    status_code=503,
                    content={
                        "error": "Server configuration incomplete: HMAC_SECRET must be set in production."
                    },
                )

        return await call_next(request)


async def read_json_body(
    request: Request, config: AppConfig
) -> tuple[dict[str, Any] | None, JSONResponse | None]:
    """Reads a JSON object body, returning either the object or an error response."""
    raw_bytes = await request.body()
    if len(raw_bytes) > json_body_limit_bytes(config):
        log_warn("Rejected oversized request body", {"maxUploadBytes": config.max_upload_bytes})
        return None, JSONResponse(
            status_code=413,
            content={"error": "Uploaded file is too large. Please take a closer photo and try again."},
        )
    try:
        parsed = json.loads(raw_bytes.decode("utf-8")) if raw_bytes else {}
    except (UnicodeDecodeError, json.JSONDecodeError):
        return None, JSONResponse(status_code=400, content={"error": "Invalid JSON request body."})
    if not isinstance(parsed, dict):
        return None, JSONResponse(status_code=400, content={"error": "Invalid JSON request body."})
    return parsed, None
