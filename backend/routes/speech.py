"""
POST /api/speak: turns server-signed text into WAV audio.
"""

from __future__ import annotations

from typing import Any, Awaitable, Callable

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, Response

from backend.core.config import AppConfig
from backend.core.logger import log_error, log_function_call
from backend.core.request_guards import read_json_body, run_sync_or_async
from backend.core.signer import verify_signed_payload
from backend.services.gemini_errors import classify_gemini_error
from backend.services.tts_service import SpeechSignatureError

TtsSynthesizerFn = Callable[[AppConfig, dict[str, Any], int | None], bytes | Awaitable[bytes]]


def build_router(
    config: AppConfig,
    get_now_ms: Callable[[], int],
    run_tts_synthesizer: TtsSynthesizerFn,
) -> APIRouter:
    router = APIRouter()

    @router.post("/api/speak")
    async def speak(request: Request) -> Response:
        body, err_resp = await read_json_body(request, config)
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
            wav_bytes = await run_sync_or_async(
                run_tts_synthesizer, config, signed_speech, get_now_ms()
            )
            return Response(
                content=wav_bytes,
                status_code=200,
                media_type="audio/wav",
                headers={"Cache-Control": "no-store"},
            )
        except SpeechSignatureError as exc:
            return JSONResponse(status_code=exc.status_code, content={"error": str(exc)})
        except Exception as exc:
            classified = classify_gemini_error(exc, operation="speak")
            log_error(
                "POST /api/speak failed",
                {
                    "errorCode": classified.error_code,
                    "statusCode": classified.status_code,
                    "message": str(exc) or "Speech synthesis failed.",
                },
            )
            return classified.to_json_response()

    return router
