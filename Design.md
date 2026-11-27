# LabelBol — Design & Architecture

## 1. Purpose and core safety principle

LabelBol is a mobile-first, single-column web app for rice and cotton farmers in India. It starts from the pesticide bottle the farmer already holds.

1. **Gemini only reads the label.** The label reader is told never to fill gaps from memory of a brand name.
2. **The farmer confirms what was read.** The fields are read-only: confirm, or retake the photo.
3. **Plain Python code checks safety and calculates the dose**, using `banned.csv` and `approved_uses.csv`.
4. **Output text comes from fixed templates** (English, Kannada, Hindi), with numbers filled in by code. Gemini TTS only speaks that text.

If anything is missing or unclear, the app gives no dose, says why, and says to ask an agriculture officer.

---

## 2. Architecture

One Cloud Run service: a Python 3.12 FastAPI server that serves both `/api/*` and the built React app (`dist/`). There is no database, login or saved user data.

```
Phone browser (React 19 + Tailwind)
  | photo resized in the browser: longest edge <= 2048px, JPEG 0.9
  |
  |  POST /api/read-label        { imageBase64, mimeType }
  v
FastAPI ---> Gemini label model (structured output, store=false)
  |          reading is HMAC-signed, domain "label-reading"
  v
Farmer confirms the reading (read-only)
  |
  |  POST /api/calculate-dose    { signedReading, crop, pest,
  |                                plotAcres, tankLitres, language }
  v
verify signature --> check farm input --> load CSVs --> safety gate
  |                                                       |
  |                                          refused -----+----- approved
  |                                             |                   |
  |                                      refusal template     dose calculator
  |                                             |             + dose template
  |          text is HMAC-signed, domain "speech-text"
  v
Result screen: text, mixing cards or refusal, Play button
  |
  |  POST /api/speak             { signedSpeech }
  v
verify signature ---> Gemini TTS model (store=false) ---> audio/wav
```

### Trust boundaries

- The browser is not trusted. It can send back only a reading and a text that the server signed; edited or expired ones get `403`. Signatures last 15 minutes (`HMAC_TTL_MS`).
- The two signature domains are separate, so a signed reading cannot be used as speech text.
- Crop, pest, plot size and tank size come from the browser and are checked on each request (plot up to 10,000 acres, tank up to 5,000 L).
- The Gemini key and the signing secret stay on the server.

---

## 3. Safety gate (`backend/services/safety_checker.py`)

Checks run in this order. The first failure refuses.

| # | Check | Reason code |
|---|-------|-------------|
| 0 | Both CSVs exist, are valid and have at least one row | `data_unavailable` |
| 1 | No ingredient name contains a name in `banned.csv` (whole word, any case) | `banned_ingredient` |
| 2 | The photo is a pesticide label | `not_pesticide_label` |
| 3 | Readable, with composition text, ingredients and formulation code | `label_unreadable` |
| 4 | Each ingredient name and strength number appears in the composition text | `composition_mismatch` |
| 5 | A specific pest was chosen | `pest_not_sure` |
| 6 | Exactly one approved row matches crop, pest, formulation, ingredients and strengths | `unapproved_use` |

Invalid farm input is refused before the gate with `invalid_farm_input`.

Every row in `banned.csv` refuses, whatever its status (banned, refused or restricted). Formulation-specific or crop-specific restrictions are not distinguished.

---

## 4. Dose calculation (`backend/services/dose_calculator.py`)

- `1 ha = 2.47105 acres`. Intermediate values are not rounded.
- Product amounts are rounded **down** to 0.1, never up. Water is rounded to 1 decimal.
- A range of water per hectare gives two separate plans. They are never mixed. Only the higher-water plan is spoken.
- Handles less than one tank, an exact number of full tanks, a part-filled last tank, dose ranges, and granules used without water (both water values `0`).

---

## 5. Data files

Read from `DATA_DIR` (default `data`) on each request that needs them. Any `DATA_DIR` other than `data` shows a `TEST DATA - do not use` banner.

**`approved_uses.csv`**

```
ingredients,formulation,crop,pest,dose_min_per_ha,dose_max_per_ha,dose_unit,water_min_l_per_ha,water_max_l_per_ha,waiting_days,source
```

- `ingredients`: `Name 25%`, or `Name 50% + Other 1.8%` for combinations.
- Doses are of the formulated product per hectare. `dose_unit` is `ml` or `g`. `crop` is `rice` or `cotton`.
- All numeric columns are required, including water and waiting days.
- One invalid row makes the whole dataset unavailable.

**`banned.csv`**

```
ingredient,status,note,source
```

`ingredient`, `status` and `source` are required.

**Current state:** both files in `data/` contain only the header row, so the app refuses every bottle with `data_unavailable`. Rows must come from the official documents and be checked by hand. `tests/fixtures/` holds unverified sample rows for testing only.

---

## 6. Gemini use

All calls go through `backend/services/gemini_client.py` (Interactions API, `store` forced to `false`).

| Job | Default model | Environment variable |
|-----|---------------|----------------------|
| Read the label | `gemini-4-hydrogen` | `LABEL_MODEL` |
| Speak the result (voice `Kore`; `en-IN`, `kn-IN`, `hi-IN`) | `gemini-3.8-flash-tts` | `TTS_MODEL` |
| Readability gate (**not built yet**) | `gemini-decision-1` | `DECISION_MODEL` |

---

## 7. API

| Endpoint | Purpose |
|----------|---------|
| `GET /api/health` | Status flags: production, test data, secrets configured |
| `GET /api/metadata` | Crops, pests per crop, whether data is ready |
| `POST /api/read-label` | Photo to signed label reading |
| `POST /api/calculate-dose` | Signed reading to dose or refusal, plus signed text |
| `POST /api/speak` | Signed text to WAV audio |

---

## 8. Security and limits

- Per-IP limit of 60 requests a minute (`PER_IP_MAX_RPM`), using the last `X-Forwarded-For` entry.
- Per-instance limit of 500 requests an hour (`INSTANCE_MAX_REQUESTS`).
- Both limits cover every `/api/*` route except health. They are held in memory, so each instance counts separately.
- Photos: JPEG, PNG or WebP, up to 4 MiB (`MAX_UPLOAD_BYTES`).
- In production `HMAC_SECRET` must be at least 32 characters, or `/api/*` (except health) returns `503`. In development a fixed local fallback is used.
- `/data/*`, `/public/*` and `/assets/aistudio/*` return `404`.
- Logs are JSON lines. Image and audio data and secret-named fields are removed.

---

## 9. Modules

**Server (`backend/`)**

| File | Role |
|------|------|
| `main.py` | Uvicorn entry point, loads `.env` |
| `app.py` | Wires guards, routers and static serving |
| `routes/health.py` | `/api/health` and `/api/metadata` |
| `routes/labels.py` | `/api/read-label` |
| `routes/dose.py` | `/api/calculate-dose` |
| `routes/speech.py` | `/api/speak` |
| `routes/site.py` | Unknown API paths, favicon, built React app |
| `services/label_reader.py` | Label reading prompt and response schema |
| `services/safety_checker.py` | Safety gate |
| `services/dose_calculator.py` | Tank arithmetic |
| `services/csv_loader.py` | CSV parsing and validation |
| `services/templates.py` | Fixed EN/KN/HI result and refusal sentences |
| `services/tts_service.py` | Speech from signed text |
| `services/gemini_client.py` | Gemini client |
| `models/dataset.py` | Data shapes for the CSV tables |
| `core/config.py` | Settings and model names |
| `core/request_guards.py` | Blocked paths, size limit, request checks |
| `core/rate_limiter.py` | Request limits |
| `core/signer.py` | HMAC signing and verification |
| `core/logger.py` | Redacting logger |

**Client (`src/`)**

| File | Role |
|------|------|
| `App.tsx` | Layout and step switching |
| `hooks/useDoseWorkflow.ts` | State and actions for inputs, confirm, result |
| `hooks/useSpeechPlayback.ts` | Fetches and plays the audio |
| `services/api.ts` | Calls to the backend |
| `features/farm-input/FarmInputForm.tsx` | Crop, pest, plot, tank, photo |
| `features/label-confirm/LabelConfirmCard.tsx` | Read-only confirmation |
| `features/result/ResultView.tsx` | Result text, refusal or dose, audio button |
| `features/result/MixingPlanSection.tsx` | One mixing plan card |
| `components/StepIndicator.tsx` | 3-step horizontal progress indicator (`Crop & Plot`, `Photo`, `Result`) |
| `components/PestCombobox.tsx` | Searchable, keyboard-accessible pest/disease dropdown |
| `components/InlineAlert.tsx` | Compact neutral inline alert with Retry and Dismiss actions |
| `components/LanguagePicker.tsx` | Header dropdown (English by default) |
| `components/TestDataBanner.tsx` | Test data warning |
| `lib/imageResize.ts` | Photo resize in the browser |
| `lib/formatDose.ts` | Dose number formatting |
| `i18n/uiStrings.ts` | Screen text and unit formatters in EN/KN/HI |
| `styles/index.css` | Light/dark CSS variable tokens, Inter typography, tabular numerals |
| `types.ts` | Types for API responses |

Chemical names, pest names, formulation codes and the detailed refusal reason are shown in English in every language.

---

## 10. Build, run and test

- **Development:** FastAPI on port 8000; Vite on port 3000, which proxies `/api` to it.
- **Container:** `Dockerfile` builds the React app with Node 22, then runs Uvicorn on Python 3.12 (port 8080, `APP_ENV=production`). `data/files/` and `data/photos/` are left out of the image.
- **Tests:** `uv run pytest` runs `tests/test_server.py` and `tests/test_safety_and_dose.py`. On 27 Nov 2026: 13 passed, 1 skipped (the live Gemini test, which needs `GEMINI_API_KEY`).
- **Photo evaluation:** `uv run python -m scripts.eval_photos` compares photos with `data/photos/expected.csv`, which has no rows yet. It exits with an error on any wrong dose. It compares the total product amount, not the per-tank plan.

---

## 11. Not done yet

- Official rows in `approved_uses.csv` and `banned.csv`.
- Live Gemini label reading and speech, tested on real bottle photos.
- Native-speaker review of all Kannada and Hindi text.
- Readability gate using the decision model (`ENABLE_DECISION_CHECK` has no effect).
- Spoken input and guided retake.
