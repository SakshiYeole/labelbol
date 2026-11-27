"""
GET /api/health (status flags) and GET /api/metadata (crops, pests, readiness).
"""

from __future__ import annotations

from fastapi import APIRouter
from fastapi.responses import JSONResponse

from backend.core.config import AppConfig
from backend.core.logger import log_function_call
from backend.core.signer import is_hmac_secret_valid
from backend.services.csv_loader import list_pests_by_crop, load_csv_dataset


def build_router(config: AppConfig) -> APIRouter:
    router = APIRouter()

    @router.get("/api/health")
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

    @router.get("/api/metadata")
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

    return router
