# Stage 1: Build React SPA into dist/
FROM node:22-slim AS frontend-builder
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY index.html tsconfig.json vite.config.ts ./
COPY src/ ./src/
RUN npm run build

# Stage 2: Single Cloud Run service (Python FastAPI + Uvicorn serving API & dist/)
FROM python:3.12-slim AS runtime
WORKDIR /app

COPY --from=ghcr.io/astral-sh/uv:latest /uv /usr/local/bin/uv

COPY pyproject.toml uv.lock ./
RUN uv sync --frozen --no-dev

COPY backend/ ./backend/
COPY data/ ./data/
COPY favicon.ico ./
COPY --from=frontend-builder /app/dist ./dist

ENV PORT=8080
ENV APP_ENV=production
ENV DATA_DIR=data
ENV PYTHONPATH=/app
ENV PATH="/app/.venv/bin:${PATH}"

EXPOSE 8080
CMD ["sh", "-c", "exec uvicorn backend.main:app --host 0.0.0.0 --port ${PORT:-8080}"]
