# LabelBol

**LabelBol** is a mobile-first responsive web application built for Indian rice and cotton farmers (*Open Innovation / AI for India*).

Most agricultural tools start from a sick crop and recommend a product to buy. **LabelBol starts from the pesticide bottle the farmer already holds**:
1. The farmer chooses a language from the header dropdown (**English** by default, **Kannada (`ಕನ್ನಡ`)**, or **Hindi (`हिन्दी`)**), speaks or selects crop (**Rice** or **Cotton**), pest, plot size (acres), and sprayer tank size (litres), and takes a photo of the bottle label.
2. `gemini-4-hydrogen` (via the Google GenAI Interactions API with `store=False` and structured JSON output) parses optional spoken form fields (`POST /api/parse-voice`) and transcribes **only** what is printed on the bottle (`POST /api/read-label`)—never filling gaps from memory of a brand name.
3. The farmer reviews the extracted English chemical name, strength percentage, and formulation code on a read-only confirmation screen (no manual editing).
4. Deterministic Python server code checks official CIB&RC tables (`data/banned.csv` and `data/approved_uses.csv`), calculates the exact sprayer mixing plan (rounding product **down** to `0.1`, never up), or **refuses** with the exact reason and *"ask your agriculture officer"*.
5. Fixed English, Kannada, or Hindi templates (filled strictly by code and HMAC-signed) are displayed and spoken aloud via `gemini-3.8-flash-tts` (`store=False`).

---

## Architecture Overview

```
+-----------------------------------------------------------------------+
|  Farmer's Phone Browser (React 19 + Tailwind CSS, Single Column)      |
|  - Header language dropdown (English default / Kannada / Hindi)       |
|  - Optional 15 s spoken field input (MediaRecorder -> /api/parse-voice)|
|  - Client <canvas> photo resize: <= 2048px longest edge, JPEG q=0.9   |
|  - Read-only label confirmation (no editing) + WAV audio playback     |
+-----------------------------------+-----------------------------------+
                                    | HTTPS JSON / WAV
                                    v
+-----------------------------------------------------------------------+
|  Single Cloud Run Service (Python 3.12 + FastAPI + Uvicorn)           |
|                                                                       |
|  1. Security & Rate Gate (`backend/core/`)                            |
|     - Reads rightmost Cloud Run X-Forwarded-For client IP hop         |
|     - `PER_IP_MAX_RPM` (default 60/min)                               |
|     - `INSTANCE_MAX_REQUESTS` (default 500/hr, resets hourly)         |
|     - Blocks `/data/*`, `/public/*`, `/assets/aistudio/*` (404)       |
|     - Mandatory 32+ char `HMAC_SECRET` in production                  |
|                                                                       |
|  2. Voice Field Parser (`POST /api/parse-voice`, `routes/voice.py`)   |
|     - Normalizes phone audio MIME types, enforces 1 MiB / 15 s cap    |
|     - Calls `gemini-4-hydrogen` (`store=False`, structured JSON)      |
|     - Deterministically snaps pests to CSV options & bounds numbers   |
|                                                                       |
|  3. Label Reader (`POST /api/read-label`, `routes/labels.py`)         |
|     - Calls `gemini-4-hydrogen` (Interactions API, `store=False`)     |
|     - Returns HMAC-SHA256 signed `LabelReading` + expiry              |
|                                                                       |
|  4. Safety & Dose Engine (`POST /api/calculate-dose`)                 |
|     - Verifies `label-reading` HMAC signature & TTL (`403` if invalid)|
|     - Checks `data/banned.csv` (whole-word match) &                   |
|       `data/approved_uses.csv` (exact ingredient + % + code + crop)   |
|     - Verifies ingredient name + numeric % in `composition_text`      |
|     - Computes unrounded tank math (`1 ha = 2.47105 acres`), floors   |
|       product to `0.1`, keeps min/max water plans separate            |
|     - Signs fixed EN/KN/HI text (`speech-text` HMAC domain)           |
|                                                                       |
|  5. Speech Synthesis (`POST /api/speak`, `routes/speech.py`)          |
|     - Verifies `speech-text` HMAC signature (`403` if tampered)       |
|     - Calls `gemini-3.8-flash-tts` (`store=False`) -> `audio/wav`     |
+-----------------------------------------------------------------------+
```

---

## Project Structure

```text
backend/                FastAPI server
  main.py, app.py       Uvicorn entry point and app wiring
  routes/               HTTP endpoints: health, voice, labels, dose, speech, site
  services/             CSV loading, voice parser, safety gate, dose math, templates, Gemini, TTS
  models/               Typed data shapes for CSV tables
  core/                 Config, redacting logger, HMAC signer, rate limiter, request guards
src/                    React 19 + Tailwind CSS app (imports use `@/` -> `src/`)
  main.tsx, App.tsx     Entry point, theme toggle, top bar, and step coordinator
  features/             Feature-sliced screens: farm-input (including VoiceInputBar), label-confirm, result
  components/           Shared UI: StepIndicator, PestCombobox, InlineAlert, LanguagePicker, TestDataBanner
  hooks/                Workflow state (`useDoseWorkflow`), voice recording (`useVoiceRecorder`), audio (`useSpeechPlayback`)
  services/             HTTP client boundary (`api.ts`) for `/api/*`
  lib/                  Pure browser utilities: photo resizing and dose formatting
  i18n/                 Screen text and unit formatters in English, Kannada, and Hindi
  styles/               Light/dark CSS design tokens and Tailwind v4 entry
  types.ts              Shared API request/response TypeScript types
tests/                  Backend & PDF extraction tests plus unverified sample fixtures (excluded from Docker)
scripts/                Offline CLIs: CIB&RC PDF extraction (`populate_cibrc_csvs.py`) and photo eval (`eval_photos.py`)
data/                   Official CIB&RC CSV tables, source PDFs (`files/`), and label photos (`photos/`)
```

Frontend and backend build files (`package.json`, `vite.config.ts`, `tsconfig.json`, `pyproject.toml`, `Dockerfile`) stay at the repository root so both AI Studio Build and single-container Cloud Run deployments work cleanly.

---

## Local Setup & Development

1. **Install Python dependencies with `uv`:**
   ```bash
   uv sync
   ```

2. **Install frontend dependencies:**
   ```bash
   npm install
   ```

3. **Run automated backend tests (does not modify `data/`):**
   ```bash
   uv run pytest
   ```

4. **Run locally in development (2 terminals):**
   ```bash
   # Terminal 1: FastAPI backend (with test fixtures so you don't alter data/)
   DATA_DIR=tests/fixtures uv run uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload

   # Terminal 2: Vite React frontend (proxies /api/* to :8000)
   npm run dev
   ```

**Rebuild the data tables from the PDFs** (overwrites `data/approved_uses.csv`, `data/banned.csv` and `data/approved_uses_skipped.csv`):
   ```bash
   uv run python -m scripts.populate_cibrc_csvs
   ```

5. **Evaluate real bottle photos against `data/photos/expected.csv`:**
   ```bash
   uv run python -m scripts.eval_photos
   ```

6. **Build & run as a single Cloud Run container (`Dockerfile`):**
   ```bash
   docker build -t labelbol .
   docker run -p 8080:8080 -e GEMINI_API_KEY=... -e HMAC_SECRET="$(openssl rand -hex 32)" labelbol
   ```
