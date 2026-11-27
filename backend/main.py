"""
Uvicorn entrypoint for LabelBol Python (FastAPI) backend.
Run locally:  uv run uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
Run in prod:  uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8080}
"""

from __future__ import annotations

import uvicorn
from dotenv import load_dotenv

from backend.app import create_app
from backend.core.config import load_config
from backend.core.logger import log_function_call, log_warn
from backend.core.signer import is_hmac_secret_valid

load_dotenv()
config = load_config()
if config.is_production and not is_hmac_secret_valid(config.hmac_secret):
    log_warn(
        "Starting in production without a valid 32+ char HMAC_SECRET; /api/* routes will return 503 until set."
    )

app = create_app(config)


def main() -> None:
    log_function_call(
        "server.listening",
        {
            "port": config.port,
            "isProduction": config.is_production,
            "dataDir": config.data_dir,
            "isTestData": config.is_test_data,
        },
    )
    uvicorn.run(app, host="0.0.0.0", port=config.port, log_level="info")


if __name__ == "__main__":
    main()
