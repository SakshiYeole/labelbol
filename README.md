# LabelBol

**LabelBol** is a mobile-first responsive web application built for Indian rice and cotton farmers (*Open Innovation / AI for India*).

Most agricultural tools start from a sick crop and recommend a product to buy. **LabelBol starts from the pesticide bottle the farmer already holds**:
1. The farmer selects **Kannada (`ಕನ್ನಡ`)** or **Hindi (`हिन्दी`)**, crop (**Rice** or **Cotton**), pest, plot size (acres), sprayer tank size (litres), and takes a photo of the bottle label.
2. `gemini-4-hydrogen` (via the `@google/genai` Interactions API with `store: false` and structured JSON output) transcribes **only** what is printed on the bottle—never filling gaps from memory of a brand name.
3. The farmer reviews the extracted English chemical name, strength percentage, and formulation code on a read-only confirmation screen (no manual editing).
4. Deterministic server code checks official CIB&RC tables (`data/banned.csv` and `data/approved_uses.csv`), calculates the exact sprayer mixing plan (rounding product **down** to `0.1`, never up), or **refuses** with the exact reason and *"ask your agriculture officer"*.
5. Fixed Kannada or Hindi templates (filled strictly by code and HMAC-signed) are displayed and spoken aloud via `gemini-3.8-flash-tts` (`store: false`).

---

## Architecture Overview

```
+-----------------------------------------------------------------------+
|  Farmer's Phone Browser (React 19 + Tailwind CSS, Single Column)      |
|  - Opening Kannada / Hindi selector + header toggle                   |
|  - Client <canvas> photo resize: <= 2048px longest edge, JPEG q=0.9   |
|  - Read-only label confirmation (no editing) + WAV audio playback     |
+-----------------------------------+-----------------------------------+
                                    | HTTPS JSON / WAV
                                    v
+-----------------------------------------------------------------------+
|  Single Cloud Run Service (Node.js 22 + Express 5: `node server.ts`)  |
|                                                                       |
|  1. Security & Rate Gate (`server/rateLimiter.ts`, `server/signer.ts`)|
|     - `trust proxy: 1` for real Cloud Run client IP                   |
|     - `PER_IP_MAX_RPM` (default 60/min)                               |
|     - `INSTANCE_MAX_REQUESTS` (default 500/hr, resets hourly)         |
|     - Blocks `/data/*`, `/public/*`, `/assets/aistudio/*` (404)       |
|     - Mandatory 32+ char `HMAC_SECRET` in production                  |
|                                                                       |
|  2. Label Reader (`POST /api/read-label` -> `server/labelReader.ts`)  |
|     - Calls `gemini-4-hydrogen` (`ai.interactions.create`,            |
|       `store: false`, `response_format` JSON Schema)                  |
|     - Returns HMAC-SHA256 signed `LabelReading` + expiry              |
|                                                                       |
|  3. Safety & Dose Engine (`POST /api/calculate-dose`)                 |
|     - Verifies `label-reading` HMAC signature & TTL (`403` if invalid)|
|     - Checks `data/banned.csv` (whole-word match) &                   |
|       `data/approved_uses.csv` (exact ingredient + % + code + crop)   |
|     - Verifies ingredient name + numeric % in `composition_text`      |
|     - Computes unrounded tank math (`1 ha = 2.47105 acres`), floors   |
|       product to `0.1`, keeps min/max water plans separate            |
|     - Signs fixed Kannada/Hindi text (`speech-text` HMAC domain)      |
|                                                                       |
|  4. Speech Synthesis (`POST /api/speak` -> `server/ttsService.ts`)    |
|     - Verifies `speech-text` HMAC signature (`403` if tampered)       |
|     - Calls `gemini-3.8-flash-tts` (`store: false`) -> `audio/wav`    |
+-----------------------------------------------------------------------+
```

---

## Safety Guarantees (Never Broken)
- **Model only reads; plain code calculates:** Gemini never calculates doses, tank counts, or regulatory status.
- **Zero hallucinated data:** If `data/approved_uses.csv` or `data/banned.csv` is empty or missing, or if an ingredient is banned/restricted, unclear, mismatched in `composition_text`, or unapproved for the selected crop and pest, LabelBol gives **no dose** and tells the farmer to **ask their agriculture officer**.
- **Tamper-proof stateless handoffs:** Both `/api/calculate-dose` and `/api/speak` verify domain-separated HMAC-SHA256 signatures with expiration timestamps.
- **Redacted audit logs:** Every function call and Gemini interaction is logged as structured JSON with all image/audio base64 payloads, API keys, secrets, and client IPs stripped.
- **Native-speaker review marker:** Spoken Kannada and Hindi strings come strictly from fixed code templates (`server/templates.ts`) and are explicitly marked as needing review by a native speaker before field deployment.

---

## Secrets & Environment Variables (Account-Portable Deployment)

To deploy LabelBol from GitHub into **any** Google AI Studio / Cloud Run account via **AI Studio Publish**, no code edits or gcloud commands are needed. Configure only these secrets/variables in **Settings → Secrets**:

| Variable | Required in Production? | Default | Purpose |
| :--- | :--- | :--- | :--- |
| `GEMINI_API_KEY` | **Yes** | *(injected by AI Studio)* | Server-only API key for `@google/genai` Interactions API. |
| `HMAC_SECRET` | **Yes** | *(none in prod; 503 if unset)* | Random secret string (`>= 32` chars, e.g. `openssl rand -hex 32`) signing label readings and TTS text. |
| `DATA_DIR` | Optional | `data` | Must stay `data` in production. Any other value displays the red **`TEST DATA - do not use`** banner. |
| `LABEL_MODEL` | Optional | `gemini-4-hydrogen` | Structured label extraction model (`server/config.ts`). |
| `DECISION_MODEL` | Optional | `gemini-decision-1` | Calibrated readability check model (when `ENABLE_DECISION_CHECK=true`). |
| `TTS_MODEL` | Optional | `gemini-3.8-flash-tts` | Kannada/Hindi WAV speech model (`server/config.ts`). |
| `ENABLE_DECISION_CHECK` | Optional | `false` | Keeps `gemini-decision-1` gate off until tested on label photos. |
| `PER_IP_MAX_RPM` | Optional | `60` | Per-client-IP requests per minute limit. |
| `INSTANCE_MAX_REQUESTS` | Optional | `500` | Total requests per Cloud Run instance per hour (resets hourly). |
| `MAX_UPLOAD_BYTES` | Optional | `4194304` (4 MB) | Maximum decoded upload image size in bytes. |

---

## Local Setup & Testing Without Altering `data/`

1. **Install dependencies:**
   ```bash
   npm install
   ```

2. **Run automated unit & API safety tests (does not modify `data/`):**
   ```bash
   npm test
   ```

3. **Test the full UI flow with sample fixtures (`tests/fixtures/*.csv`):**
   ```bash
   DATA_DIR=tests/fixtures npm run dev
   ```
   When `DATA_DIR=tests/fixtures`, the top of the app displays a prominent **`TEST DATA - do not use`** banner while letting you test approved, banned, range, and granule flows without altering `data/approved_uses.csv` or `data/banned.csv`.

4. **Evaluate real bottle photos against `data/photos/expected.csv`:**
   ```bash
   npx tsx scripts/evalPhotos.ts
   ```
   Reports **wrong doses (must be 0)**, **correct doses**, **correct refusals**, and **false refusals**.

5. **Production build & start check:**
   ```bash
   npm run build
   HMAC_SECRET="$(openssl rand -hex 32)" NODE_ENV=production npm start
   ```
