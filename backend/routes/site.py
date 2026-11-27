"""
Non-API serving: unknown /api paths, the favicon and the built React app.
Register this last, because it contains catch-all routes.
"""

from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.responses import FileResponse, JSONResponse, PlainTextResponse, Response
from fastapi.staticfiles import StaticFiles


def register_site_routes(app: FastAPI, root_dir: Path) -> None:
    dist_dir = root_dir / "dist"
    dist_index_html = dist_dir / "index.html"
    root_favicon = root_dir / "favicon.ico"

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
