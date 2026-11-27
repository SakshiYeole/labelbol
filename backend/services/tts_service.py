"""
Server-side speech synthesis service for LabelBol using the Gemini Interactions API.
Verifies the HMAC-SHA256 signature and expiry on server-generated English, Kannada,
or Hindi template text before calling gemini-3.8-flash-tts with store=False,
returning a complete unary WAV buffer and rejecting any unsigned or tampered text.
"""

from __future__ import annotations

import base64
from typing import Any

from backend.core.config import AppConfig
from backend.core.logger import log_function_call, log_gemini_call
from backend.core.signer import verify_signed_payload
from backend.services.gemini_client import create_interaction


class SpeechSignatureError(Exception):
    def __init__(self, reason: str) -> None:
        super().__init__(f"Rejected speech synthesis request ({reason}).")
        self.status_code = 403


def _get_field(obj: Any, name: str, default: Any = None) -> Any:
    if isinstance(obj, dict):
        return obj.get(name, default)
    return getattr(obj, name, default)


def _extract_audio_base64(interaction: Any) -> tuple[str, str]:
    output_audio = _get_field(interaction, "output_audio")
    if output_audio is not None:
        data = _get_field(output_audio, "data")
        mime = _get_field(output_audio, "mime_type") or "audio/wav"
        if isinstance(data, str) and data:
            return data, str(mime)

    outputs = _get_field(interaction, "outputs") or []
    for item in outputs:
        if _get_field(item, "type") == "audio":
            data = _get_field(item, "data")
            mime = _get_field(item, "mime_type") or "audio/wav"
            if isinstance(data, str) and data:
                return data, str(mime)

    raise RuntimeError("Gemini TTS interaction returned no audio output.")


def synthesize_signed_speech(
    *,
    config: AppConfig,
    signed_speech: dict[str, Any],
    now_ms: int | None = None,
) -> bytes:
    """Verifies the signed speech envelope and synthesizes WAV audio with store=False."""
    payload_preview = signed_speech.get("payload") if isinstance(signed_speech, dict) else None
    log_function_call(
        "synthesize_signed_speech",
        {
            "model": config.tts_model,
            "language": payload_preview.get("language") if isinstance(payload_preview, dict) else None,
        },
    )

    verification = verify_signed_payload(
        domain="speech-text",
        envelope=signed_speech,
        secret=config.hmac_secret,
        now_ms=now_ms,
    )
    if not verification.valid:
        raise SpeechSignatureError(verification.reason or "invalid_signature")

    speech_payload = signed_speech.get("payload")
    if (
        not isinstance(speech_payload, dict)
        or speech_payload.get("language") not in ("en", "kn", "hi")
        or not isinstance(speech_payload.get("text"), str)
        or not speech_payload["text"].strip()
    ):
        raise SpeechSignatureError("invalid_payload")

    lang = speech_payload["language"]
    bcp47_language = "en-IN" if lang == "en" else ("kn-IN" if lang == "kn" else "hi-IN")

    input_payload = [
        {
            "type": "text",
            "text": speech_payload["text"],
            "annotations": [
                {
                    "type": "speech_metadata",
                    "style": "Clear, calm, steady agricultural safety guidance",
                }
            ],
        }
    ]

    generation_config = {
        "speech_config": [
            {
                "language": bcp47_language,
                "voice": "Kore",
            }
        ]
    }

    request_config_log = {
        "store": False,
        "response_format": {"type": "audio"},
        "generation_config": generation_config,
    }

    try:
        interaction = create_interaction(
            config,
            {
                "model": config.tts_model,
                "store": False,
                "input": input_payload,
                "response_format": {"type": "audio"},
                "generation_config": generation_config,
            },
            api_version="v1beta",
        )
        audio_base64, mime_type = _extract_audio_base64(interaction)
        wav_bytes = base64.b64decode(audio_base64)

        log_gemini_call(
            operation="synthesize_signed_speech",
            model=config.tts_model,
            prompt=input_payload,
            config=request_config_log,
            output={
                "mimeType": mime_type,
                "audioBase64": audio_base64,
                "wavByteLength": len(wav_bytes),
            },
        )
        return wav_bytes
    except Exception as exc:
        log_gemini_call(
            operation="synthesize_signed_speech",
            model=config.tts_model,
            prompt=input_payload,
            config=request_config_log,
            error=str(exc),
        )
        raise
