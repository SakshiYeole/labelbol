# LabelBol — Design & Architecture

## Overview
LabelBol is a mobile-first responsive web application for rice and cotton farmers in India. Starting from a pesticide bottle the farmer already holds, LabelBol:
1. Reads only printed text from a photo of the bottle's composition label (`gemini-4-hydrogen` with structured output, `store: false`).
2. Shows the extracted text for read-only farmer confirmation (no manual editing).
3. Checks official CIB&RC banned/restricted (`data/banned.csv`) and approved-use (`data/approved_uses.csv`) tables in deterministic server code.
4. Calculates tank-by-tank sprayer mixing plans using unrounded values (rounding product down to `0.1` and water to `1` decimal), or refuses with a clear reason and *"ask your agriculture officer"*.
5. Speaks fixed Kannada or Hindi templates filled by code (`gemini-3.8-flash-tts`, `store: false`).

## Architecture & Trust Boundaries

```
Mobile Browser (Single-Column React + System Fonts)
  |-- GET  /api/metadata        -> crop/pest lists + isTestData banner flag
  |-- POST /api/read-label      -> photo (<=2048px JPEG 0.9) -> signed reading + expiry
  |-- POST /api/calculate-dose  -> verifies reading HMAC -> safety & dose math -> signed KN/HI text
  |-- POST /api/speak           -> verifies speech HMAC -> WAV audio
  v
Node.js 22 + Express Server (Single Cloud Run Service via AI Studio Publish)
  |-- Rate Limiter: real IP (trust proxy: 1), PER_IP_MAX_RPM (default 60/min),
  |                 hourly resetting INSTANCE_MAX_REQUESTS (default 500/hr)
  |-- Signer: mandatory HMAC_SECRET in production, domain-separated HMAC-SHA256 + TTL
  |-- Logger: logs function & Gemini calls; strips image/audio bytes, keys & personal data
  |-- Local Data: data/banned.csv & data/approved_uses.csv (never statically served)
```

## Current Build Status
- **Step 1 (Complete):** `AGENTS.md`, `Design.md`, `.gitignore`, `.env.example`, centralized config (`server/config.ts`), redacting logger (`server/logger.ts`), HMAC-SHA256 signer (`server/signer.ts`), real-IP + hourly instance rate limiter (`server/rateLimiter.ts`), Express shell (`server/app.ts`, `server.ts`), and Step 1 automated tests (`tests/step1Server.test.ts`).
- **Next Steps:** Step 2 (CSV loader, whole-word banned check, deterministic dose calculator & edge-case tests), Step 3a/3b (draft CSVs from official PDFs when unblocked; otherwise continue Steps 4–7 with header-only CSVs and test fixtures first).
