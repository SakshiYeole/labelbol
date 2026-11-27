"""
FastAPI application factory for LabelBol.
Wires the request guards, the /api routers and static dist/ SPA serving.
"""

from __future__ import annotations

import time
from pathlib import Path
from typing import Any, Callable

from fastapi import FastAPI

from backend.core.config import AppConfig
from backend.core.rate_limiter import RateLimiter
from backend.core.request_guards import register_security_middleware
from backend.routes import dose, health, labels, speech
from backend.routes.labels import LabelReaderFn
from backend.routes.site import register_site_routes
from backend.routes.speech import TtsSynthesizerFn
from backend.services.label_reader import read_label_from_image
from backend.services.tts_service import synthesize_signed_speech


def create_app(
    config: AppConfig,
    *,
    now_fn: Callable[[], int] | None = None,
    label_reader_fn: LabelReaderFn | None = None,
    tts_synthesizer_fn: TtsSynthesizerFn | None = None,
    project_root: Path | None = None,
) -> FastAPI:
    """Builds and returns a configured FastAPI application."""
    app = FastAPI(title="LabelBol", docs_url=None, redoc_url=None, openapi_url=None)
    get_now_ms = now_fn or (lambda: int(time.time() * 1000))
    root_dir = project_root or Path(__file__).resolve().parent.parent

    def default_label_reader(cfg: AppConfig, image_b64: str, mime: str) -> dict[str, Any]:
        return read_label_from_image(config=cfg, image_base64=image_b64, mime_type=mime)

    def default_tts_synthesizer(
        cfg: AppConfig, signed_speech: dict[str, Any], now_ms: int | None
    ) -> bytes:
        return synthesize_signed_speech(config=cfg, signed_speech=signed_speech, now_ms=now_ms)

    run_label_reader = label_reader_fn or default_label_reader
    run_tts_synthesizer = tts_synthesizer_fn or default_tts_synthesizer

    rate_limiter = RateLimiter(
        per_ip_max_rpm=config.per_ip_max_rpm,
        instance_max_requests_per_hour=config.instance_max_requests_per_hour,
        now_fn=get_now_ms,
    )

    register_security_middleware(app, config, rate_limiter)

    app.include_router(health.build_router(config))
    app.include_router(labels.build_router(config, get_now_ms, run_label_reader))
    app.include_router(dose.build_router(config, get_now_ms))
    app.include_router(speech.build_router(config, get_now_ms, run_tts_synthesizer))
    register_site_routes(app, root_dir)

    return app
