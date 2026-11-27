"""
FastAPI application factory for LabelBol.
Wires path-confinement guards blocking /data, /public, and /assets/aistudio
exposure, upload size limits, per-IP and hourly instance rate limits, mandatory
production HMAC_SECRET checks, core /api/* endpoints, and static dist/ SPA serving.
"""

from __future__ import annotations

import base64
import json
import math
import re
import time
from pathlib import Path
from typing import Any, Awaitable, Callable

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles

from backend.config import AppConfig
from backend.csv_loader import list_pests_by_crop, load_csv_dataset
from backend.dose_calculator import calculate_dose
from backend.label_reader import read_label_from_image
from backend.logger import log_error, log_function_call, log_warn
from backend.rate_limiter import RateLimiter
from backend.safety_checker import check_safety_and_match
from backend.signer import is_hmac_secret_valid, sign_payload, verify_signed_payload
from backend.templates import (
    SupportedLanguage,
    build_approved_speech_payload,
    build_refusal_speech_payload,
)
from backend.tts_service import SpeechSignatureError, synthesize_signed_speech

ALLOWED_IMAGE_MIME_TYPES = {"image/jpeg", "image/png", "image/webp"}
_BASE64_CHARS_RE = re.compile(r"^[A-Za-z0-9+/=\s]+$")

LabelReaderFn = Callable[[AppConfig, str, str], dict[str, Any] | Awaitable[dict[str, Any]]]
TtsSynthesizerFn = Callable[[AppConfig, dict[str, Any], int | None], bytes | Awaitable[bytes]]


def _strip_data_url_prefix(raw: str) -> str:
    comma_idx = raw.find(",")
    if raw.startswith("data:") and comma_idx != -1:
        return raw[comma_idx + 1 :].strip()
    return raw.strip()


def _is_supported_language(val: Any) -> bool:
    return val in ("en", "kn", "hi")


def _is_supported_crop(val: Any) -> bool:
    return val in ("rice", "cotton")


async def _maybe_await(value: Any) -> Any:
    if hasattr(value, "__await__"):
        return await value
    return value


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
    dist_dir = root_dir / "dist"
    dist_index_html = dist_dir / "index.html"
    root_favicon = root_dir / "favicon.ico"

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

    json_body_limit_bytes = math.ceil(config.max_upload_bytes * 1.45) + 8192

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
                if int(content_length_hdr) > json_body_limit_bytes:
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

    async def _read_json_body(request: Request) -> tuple[dict[str, Any] | None, JSONResponse | None]:
        raw_bytes = await request.body()
        if len(raw_bytes) > json_body_limit_bytes:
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

    @app.get("/api/health")
    async def health() -> JSONResponse:
        return JSONResponse(
            status_code=200,
            content={
                "ok": True,
                "isProduction": config.is_production,
                "isTestData": config.is_test_data,
                "hmacConfigured": is_hmac_secret_valid(config.hmac_secret),
                "geminiKeyConfigured": bool(config.gemini_api_key),
            },
        )

    @app.get("/api/metadata")
    async def metadata() -> JSONResponse:
        log_function_call(
            "GET /api/metadata",
            {"dataDir": config.data_dir, "isTestData": config.is_test_data},
        )
        dataset = load_csv_dataset(config.data_dir)
        return JSONResponse(
            status_code=200,
            content={
                "isTestData": config.is_test_data,
                "dataReady": dataset.ready,
                "crops": ["rice", "cotton"],
                "pestsByCrop": list_pests_by_crop(dataset.approved_rows),
            },
        )

    @app.post("/api/read-label")
    async def read_label(request: Request) -> JSONResponse:
        body, err_resp = await _read_json_body(request)
        if err_resp is not None or body is None:
            return err_resp  # type: ignore[return-value]

        log_function_call("POST /api/read-label", {"mimeType": body.get("mimeType")})

        mime_type = body.get("mimeType", "").strip().lower() if isinstance(body.get("mimeType"), str) else ""
        raw_base64 = (
            _strip_data_url_prefix(body["imageBase64"])
            if isinstance(body.get("imageBase64"), str)
            else ""
        )

        if mime_type not in ALLOWED_IMAGE_MIME_TYPES:
            return JSONResponse(
                status_code=400,
                content={
                    "error": "Unsupported image format. Please upload a JPEG, PNG, or WebP photo."
                },
            )

        if not raw_base64 or not _BASE64_CHARS_RE.match(raw_base64):
            return JSONResponse(
                status_code=400,
                content={"error": "Missing or invalid base64 image data."},
            )

        try:
            decoded_bytes = base64.b64decode(raw_base64, validate=False)
        except Exception:
            return JSONResponse(
                status_code=400,
                content={"error": "Missing or invalid base64 image data."},
            )

        if len(decoded_bytes) == 0:
            return JSONResponse(status_code=400, content={"error": "Uploaded image is empty."})

        if len(decoded_bytes) > config.max_upload_bytes:
            return JSONResponse(
                status_code=413,
                content={
                    "error": "Photo exceeds maximum allowed upload size. Please retake or resize the photo."
                },
            )

        try:
            reading = await _maybe_await(run_label_reader(config, raw_base64, mime_type))
            signed_reading = sign_payload(
                domain="label-reading",
                payload=reading,
                secret=config.hmac_secret,
                ttl_ms=config.hmac_ttl_ms,
                now_ms=get_now_ms(),
            )
            return JSONResponse(status_code=200, content={"signedReading": signed_reading})
        except Exception as exc:
            message = str(exc) or "Label reading failed."
            log_error("POST /api/read-label failed", {"message": message})
            if (
                "GEMINI_API_KEY is not configured" in message
                or "API_KEY_INVALID" in message
                or "PERMISSION_DENIED" in message
            ):
                return JSONResponse(
                    status_code=503,
                    content={
                        "error": "GEMINI_API_KEY is missing or invalid on the server. Please check environment secrets."
                    },
                )
            return JSONResponse(
                status_code=502,
                content={
                    "error": f"Could not read the label ({message[:140]}). Please try again or ask your agriculture officer."
                },
            )

    @app.post("/api/calculate-dose")
    async def calculate_dose_endpoint(request: Request) -> JSONResponse:
        body, err_resp = await _read_json_body(request)
        if err_resp is not None or body is None:
            return err_resp  # type: ignore[return-value]

        log_function_call(
            "POST /api/calculate-dose",
            {
                "crop": body.get("crop"),
                "pest": body.get("pest"),
                "plotAcres": body.get("plotAcres"),
                "tankLitres": body.get("tankLitres"),
                "language": body.get("language"),
            },
        )

        current_now = get_now_ms()
        signed_reading = body.get("signedReading")

        sig_check = verify_signed_payload(
            domain="label-reading",
            envelope=signed_reading,
            secret=config.hmac_secret,
            now_ms=current_now,
        )
        if not sig_check.valid or not isinstance(signed_reading, dict):
            return JSONResponse(
                status_code=403,
                content={
                    "error": f"Invalid or expired label reading ({sig_check.reason or 'invalid'}). Please retake the photo."
                },
            )

        raw_language = body.get("language")
        if not _is_supported_language(raw_language):
            return JSONResponse(
                status_code=400,
                content={"error": 'Language must be "en" (English), "kn" (Kannada), or "hi" (Hindi).'},
            )
        language: SupportedLanguage = raw_language

        crop = body.get("crop")
        pest = body.get("pest", "").strip() if isinstance(body.get("pest"), str) else ""

        try:
            plot_acres = float(body.get("plotAcres"))  # type: ignore[arg-type]
            tank_litres = float(body.get("tankLitres"))  # type: ignore[arg-type]
        except (TypeError, ValueError):
            plot_acres = float("nan")
            tank_litres = float("nan")

        if (
            not _is_supported_crop(crop)
            or not pest
            or not math.isfinite(plot_acres)
            or plot_acres <= 0
            or plot_acres > 10_000
            or not math.isfinite(tank_litres)
            or tank_litres <= 0
            or tank_litres > 5_000
        ):
            speech = build_refusal_speech_payload("invalid_farm_input", language)
            signed_speech = sign_payload(
                domain="speech-text",
                payload=speech,
                secret=config.hmac_secret,
                ttl_ms=config.hmac_ttl_ms,
                now_ms=current_now,
            )
            return JSONResponse(
                status_code=200,
                content={
                    "outcome": "refused",
                    "isTestData": config.is_test_data,
                    "reasonCode": "invalid_farm_input",
                    "reasonDetail": "Crop, pest, plot size (acres), and sprayer tank size (litres) must all be valid positive values.",
                    "signedSpeech": signed_speech,
                },
            )

        dataset = load_csv_dataset(config.data_dir)
        safety_outcome = check_safety_and_match(
            dataset=dataset,
            reading=signed_reading["payload"],
            crop=crop,
            pest=pest,
        )

        if not safety_outcome.approved or safety_outcome.matched_row is None:
            reason_code = safety_outcome.reason_code or "unapproved_use"
            speech = build_refusal_speech_payload(reason_code, language)
            signed_speech = sign_payload(
                domain="speech-text",
                payload=speech,
                secret=config.hmac_secret,
                ttl_ms=config.hmac_ttl_ms,
                now_ms=current_now,
            )
            refused_body: dict[str, Any] = {
                "outcome": "refused",
                "isTestData": config.is_test_data,
                "reasonCode": reason_code,
                "reasonDetail": f"{safety_outcome.reason_detail} Please ask your agriculture officer.",
                "signedSpeech": signed_speech,
            }
            if safety_outcome.matched_banned_row is not None:
                refused_body["matchedBannedStatus"] = safety_outcome.matched_banned_row.status
            return JSONResponse(status_code=200, content=refused_body)

        dose = calculate_dose(
            row=safety_outcome.matched_row,
            plot_acres=plot_acres,
            tank_litres=tank_litres,
        )
        speech = build_approved_speech_payload(dose, language)
        signed_speech = sign_payload(
            domain="speech-text",
            payload=speech,
            secret=config.hmac_secret,
            ttl_ms=config.hmac_ttl_ms,
            now_ms=current_now,
        )
        return JSONResponse(
            status_code=200,
            content={
                "outcome": "approved",
                "isTestData": config.is_test_data,
                "dose": dose,
                "signedSpeech": signed_speech,
            },
        )

    @app.post("/api/speak")
    async def speak(request: Request) -> Response:
        body, err_resp = await _read_json_body(request)
        if err_resp is not None or body is None:
            return err_resp  # type: ignore[return-value]

        signed_speech = body.get("signedSpeech")
        payload_preview = signed_speech.get("payload") if isinstance(signed_speech, dict) else None
        log_function_call(
            "POST /api/speak",
            {"language": payload_preview.get("language") if isinstance(payload_preview, dict) else None},
        )

        if not isinstance(signed_speech, dict):
            return JSONResponse(status_code=403, content={"error": "Missing signed speech payload."})

        pre_check = verify_signed_payload(
            domain="speech-text",
            envelope=signed_speech,
            secret=config.hmac_secret,
            now_ms=get_now_ms(),
        )
        if not pre_check.valid:
            return JSONResponse(
                status_code=403,
                content={"error": f"Invalid or expired speech signature ({pre_check.reason or 'invalid'})."},
            )

        try:
            wav_bytes = await _maybe_await(run_tts_synthesizer(config, signed_speech, get_now_ms()))
            return Response(
                content=wav_bytes,
                status_code=200,
                media_type="audio/wav",
                headers={"Cache-Control": "no-store"},
            )
        except SpeechSignatureError as exc:
            return JSONResponse(status_code=exc.status_code, content={"error": str(exc)})
        except Exception as exc:
            log_error("POST /api/speak failed", {"message": str(exc)})
            return JSONResponse(
                status_code=502,
                content={
                    "error": "Audio playback is temporarily unavailable. Please read the guidance shown on screen."
                },
            )

    @app.api_route("/api/{rest:path}", methods=["GET", "POST", "PUT", "PATCH", "DELETE"])
    async def unknown_api(request: Request, rest: str) -> JSONResponse:
        return JSONResponse(
            status_code=404,
            content={"error": f"Unknown API endpoint: {request.method} /api/{rest}"},
        )

    @app.get("/favicon.ico")
    async def favicon() -> Response:
        if root_favicon.exists():
            return FileResponse(root_favicon)
        return Response(status_code=204)

    # Serve built React SPA assets from dist/assets if present
    dist_assets_dir = dist_dir / "assets"
    if dist_assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(dist_assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    async def spa_fallback(full_path: str) -> Response:
        if dist_dir.is_dir():
            candidate = (dist_dir / full_path).resolve()
            if (
                full_path
                and candidate.is_file()
                and dist_dir.resolve() in candidate.parents
            ):
                return FileResponse(candidate)
        if dist_index_html.is_file():
            return FileResponse(dist_index_html)
        return PlainTextResponse(
            "Client bundle not built. Run `npm run build` first (or use Vite dev server on :3000).",
            status_code=503,
        )

    return app
