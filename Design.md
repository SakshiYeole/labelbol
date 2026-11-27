# LabelBol — Design & Architecture

## 1. Purpose & Core Safety Principle
LabelBol is a mobile-first single-column web application for rice and cotton farmers in India. Unlike crop-symptom tools, LabelBol starts from the pesticide bottle already in the farmer's hand:
1. **Gemini only reads printed label text** (`gemini-4-hydrogen`, `store: false`, structured `response_format`). It is forbidden from filling gaps from memory of a brand name.
2. **Farmer confirms read-only English label fields** (`composition_text`, `active_ingredients`, `formulation_code`) or retakes the photo—no manual text editing is allowed.
3. **Deterministic server code verifies safety & calculates doses** against local CIB&RC CSV files (`data/banned.csv` and `data/approved_uses.csv`).
4. **Fixed Kannada and Hindi templates** (marked as needing native-speaker review) are filled by code, HMAC-signed, shown on screen, and spoken aloud via `gemini-3.8-flash-tts` (`store: false`).

---

## 2. End-to-End Data Flow & Trust Boundaries

```
[Phone Camera / File Input]
       |
       v
src/utils/imageResize.ts (<= 2048px longest edge, JPEG quality 0.9)
       |
       | POST /api/read-label { imageBase64, mimeType }
       v
server/labelReader.ts -> gemini-4-hydrogen (Interactions API, store: false)
       |
       | server/signer.ts signs payload under domain "label-reading" + TTL
       v
src/components/LabelConfirmCard.tsx (Read-only confirmation; no editing)
       |
       | POST /api/calculate-dose { signedReading, crop, pest, plotAcres, tankLitres, language }
       v
server/app.ts -> verifySignedPayload("label-reading") [403 on tamper/expiry]
       |
       v
server/csvLoader.ts -> server/safetyChecker.ts (Strict check order):
  0. Are both approved_uses.csv and banned.csv valid & non-empty?
  1. Whole-word match of any banned/refused/restricted ingredient?
  2. Readable pesticide label AND ingredient name + numeric % in composition_text?
  3. Exact match of ingredients + % + formulation + crop + pest in approved_uses.csv?
       |
       +--> [Refused]  -> server/templates.ts (reason + "ask your agriculture officer")
       |
       +--> [Approved] -> server/doseCalculator.ts:
              - 1 ha = 2.47105 acres; unrounded intermediate math
              - Product rounded DOWN to 0.1 (never up); water rounded to 1 decimal
              - Separate plans for min/max water/ha; speaks ONLY higher-water plan
              - Handles < 1 tank, exact full-tank multiples, dose ranges, granules
       |
       | server/signer.ts signs SpeechPayload under domain "speech-text" + TTL
       v
src/components/ResultView.tsx (Displays text + mixing cards + Play button)
       |
       | POST /api/speak { signedSpeech }
       v
server/ttsService.ts -> verifySignedPayload("speech-text") [403 on tamper/expiry]
       |
       v
gemini-3.8-flash-tts (Interactions API, store: false, audio/wav) -> Browser Audio
```

---

## 3. Module Inventory (One File Per Feature)

### Server (`server/` & `server.ts`)
- `server.ts`: HTTP entrypoint (`tsx server.ts` with Vite middleware in dev; `node server.ts` serving `dist/` in Cloud Run production).
- `server/config.ts`: Centralized settings & model names (`LABEL_MODEL`, `DECISION_MODEL`, `TTS_MODEL`, `DATA_DIR`, `HMAC_SECRET`, rate/upload caps).
- `server/logger.ts`: Structured JSON audit logger for function calls and Gemini calls; strips base64 media, API keys, HMAC secrets, and client IPs.
- `server/signer.ts`: Domain-separated (`label-reading` vs `speech-text`) canonical JSON HMAC-SHA256 signing and timing-safe verification with expiry.
- `server/rateLimiter.ts`: Per-IP sliding-minute limiter (`PER_IP_MAX_RPM=60`) via `trust proxy: 1` + hourly resetting instance cap (`INSTANCE_MAX_REQUESTS=500`).
- `server/csvLoader.ts`: RFC-4180 CSV parser and strict schema validator for `approved_uses.csv` and `banned.csv`.
- `server/safetyChecker.ts`: Deterministic 4-stage safety gate (CSV readiness -> whole-word banned check -> literal `composition_text` check -> exact approved-use match).
- `server/doseCalculator.ts`: Pure tank-math calculator (`ACRES_PER_HECTARE = 2.47105`, `floorProductToTenths`, `roundWaterToTenths`).
- `server/templates.ts`: Fixed Kannada (`kn`) and Hindi (`hi`) approved and refusal templates marked for native-speaker review.
- `server/geminiClient.ts`: Server-only `@google/genai` client factory (`v1` Interactions client + `v1beta` Decisions client).
- `server/labelReader.ts`: Structured `gemini-4-hydrogen` label reader (`store: false`).
- `server/ttsService.ts`: HMAC-verified `gemini-3.8-flash-tts` unary WAV speech synthesizer (`store: false`).
- `server/app.ts`: Express 5 route wiring, restricted static path blocker (`/data/*`, `/public/*`, `/assets/aistudio/*` -> `404`), and upload byte guards.

### Client (`src/`)
- `src/shared/types.ts`: Shared TypeScript contracts across client and server.
- `src/i18n/uiStrings.ts`: Kannada and Hindi UI dictionary (chemical names and formulation codes remain in English).
- `src/utils/imageResize.ts`: Browser `<canvas>` resizer (`<= 2048px`, JPEG `0.9`).
- `src/components/TestDataBanner.tsx`: High-contrast `TEST DATA - do not use` banner when `DATA_DIR !== "data"`.
- `src/components/LanguagePicker.tsx`: Opening Kannada / Hindi selector card.
- `src/components/FarmInputForm.tsx`: Crop, dynamic pest select, plot/tank presets + custom inputs, and camera capture button.
- `src/components/LabelConfirmCard.tsx`: Read-only bottle confirmation card.
- `src/components/ResultView.tsx`: Approved mixing plan cards or refusal alert + signed WAV audio player.
- `src/App.tsx`: Single-column step coordinator.

### Verification & Tooling (`tests/`, `scripts/`)
- `tests/step1Server.test.ts`: Security, rate-limit, redaction, path-blocking, and `node server.ts` production boot tests.
- `tests/safetyAndDose.test.ts`: Safety gate, dose math edge cases, HMAC tamper/expiry checks, and live Gemini API smoke tests.
- `scripts/evalPhotos.ts`: Non-destructive CLI evaluator comparing real label photos against `data/photos/expected.csv`.
