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

Read from `DATA_DIR` (default `data`) on each request that needs them. For any `DATA_DIR` other than `data`, the API reports `isTestData: true`, but the screen currently shows no warning.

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

**Current state (28 Nov 2026):** `approved_uses.csv` has 433 rows (283 rice, 150 cotton) and `banned.csv` has 94, extracted by `scripts/populate_cibrc_csvs.py` from the insecticide, fungicide and herbicide lists dated 30.09.2026 and the banned list in `data/files/`.

An approved-use row is kept only when:

- its product heading and table layout are read completely,
- the active-ingredient column agrees with dose x strength (this catches unit mix-ups and rows under the wrong product),
- water and waiting period are usable, and the PDFs do not contradict themselves.

Everything else is left out, so the app refuses, and is listed with a reason in `data/approved_uses_skipped.csv` (243 rows). Some real approved uses are therefore missing. Biological pesticide and plant growth regulator lists are not included.

**The rows have not all been checked by a person.** The demo bottles and a sample of rows were compared with the PDF pages. `tests/fixtures/` holds unverified sample rows for testing only.

---

## 6. Gemini use

All calls go through `backend/services/gemini_client.py` (Interactions API, `store` forced to `false`, with automatic short backoff retries up to 3 attempts on transient `503`/timeout spikes). Upstream errors are mapped by `backend/services/gemini_errors.py` into consistent `{ error, errorCode, retryable }` JSON responses.

| Job | Default model | Environment variable |
|-----|---------------|----------------------|
| Read the label & parse spoken form inputs | `gemini-4-hydrogen` | `LABEL_MODEL` |
| Speak the result (voice `Kore`; `en-IN`, `kn-IN`, `hi-IN`) | `gemini-3.8-flash-tts` | `TTS_MODEL` |
| Readability gate (**not built yet**) | `gemini-decision-1` | `DECISION_MODEL` |

---

## 7. API

| Endpoint | Purpose |
|----------|---------|
| `GET /api/health` | Status flags: production, test data, secrets configured |
| `GET /api/metadata` | Crops, pests per crop, whether data is ready |
| `POST /api/parse-voice` | Short spoken audio clip (up to 15 s) to sanitized crop, pest, plot, and tank form fields |
| `POST /api/read-label` | Photo to signed label reading |
| `POST /api/calculate-dose` | Signed reading to dose or refusal, plus signed text |
| `POST /api/speak` | Signed text to WAV audio |

---

## 8. Security and limits

- Per-IP limit of 60 requests a minute (`PER_IP_MAX_RPM`), using the last `X-Forwarded-For` entry.
- Per-instance limit of 500 requests an hour (`INSTANCE_MAX_REQUESTS`).
- Both limits cover every `/api/*` route except health. They are held in memory, so each instance counts separately.
- Photos: JPEG, PNG or WebP, up to 4 MiB (`MAX_UPLOAD_BYTES`).
- Spoken form clips: WebM, MP4/M4A, AAC, OGG, WAV or MP3, up to 1 MiB (`MAX_VOICE_UPLOAD_BYTES`) and 15 seconds. Parsed fields are validated in Python against the approved crop/pest lists and numeric bounds before returning.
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
| `routes/voice.py` | `/api/parse-voice` (MIME normalization, size validation, spoken farm-input parsing) |
| `routes/labels.py` | `/api/read-label` |
| `routes/dose.py` | `/api/calculate-dose` |
| `routes/speech.py` | `/api/speak` |
| `routes/site.py` | Unknown API paths, favicon, built React app |
| `services/voice_parser.py` | Spoken form-field extraction prompt, structured schema, and deterministic validation |
| `services/label_reader.py` | Label reading prompt and response schema |
| `services/safety_checker.py` | Safety gate |
| `services/dose_calculator.py` | Tank arithmetic |
| `services/csv_loader.py` | CSV parsing and validation |
| `services/templates.py` | Fixed EN/KN/HI result and refusal sentences |
| `services/tts_service.py` | Speech from signed text |
| `services/gemini_client.py` | Gemini client with `store=false` and transient 503/timeout retry |
| `services/gemini_errors.py` | Centralized Gemini/HTTP error classifier (`{ error, errorCode, retryable }`) |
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
| `hooks/useVoiceRecorder.ts` | Browser `MediaRecorder` hook (MIME detection, 15 s / 1 MiB cap, track cleanup) |
| `services/api.ts` | Calls to the backend |
| `features/farm-input/FarmInputForm.tsx` | Crop, pest, plot, tank, photo |
| `features/farm-input/VoiceInputBar.tsx` | Spoken field input bar with live timer and transcript preview |
| `features/label-confirm/LabelConfirmCard.tsx` | Read-only confirmation |
| `features/result/ResultView.tsx` | Result text, refusal or dose, audio button |
| `features/result/MixingPlanSection.tsx` | One mixing plan card |
| `components/StepIndicator.tsx` | 3-step horizontal progress indicator (`Crop & Plot`, `Photo`, `Result`) |
| `components/PestCombobox.tsx` | Searchable, keyboard-accessible pest/disease dropdown |
| `components/InlineAlert.tsx` | Compact neutral inline alert with Retry and Dismiss actions |
| `components/LanguagePicker.tsx` | Header dropdown (English by default) |
| `components/TestDataBanner.tsx` | Test data warning (not shown at present) |
| `lib/apiError.ts` | Unified JSON/non-JSON/offline API error parser |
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
- **Tests:** `uv run pytest` runs `tests/test_server.py`, `tests/test_safety_and_dose.py`, `tests/test_extraction.py`, `tests/test_voice_parser.py`, and `tests/test_error_handling.py`.
- **Photo evaluation:** `uv run python -m scripts.eval_photos` compares photos with `data/photos/expected.csv`, which has no rows yet. It exits with an error on any wrong dose. It compares the total product amount, not the per-tank plan.

---

## 11. Not done yet

- A person's check of every row in `approved_uses.csv` and `banned.csv`, and review of the left-out rows (see section 5).
- The test data warning on screen.
- Live Gemini label reading and speech, tested on real bottle photos.
- Native-speaker review of all Kannada and Hindi text.
- Readability gate using the decision model (`ENABLE_DECISION_CHECK` has no effect yet) and guided photo retake.
- The data refresh process in section 12.

---

## 12. Planned: keeping the data current (not built)

**Goal:** keep the tables up to date without adding any waiting time for the farmer. Extraction never runs during a request.

```
BACKGROUND (only when a new official PDF appears)
  new PDF --> extract --> automatic checks --> person reviews changed rows
          --> publish a new data version (CSVs + "as on" date)

FARMER REQUEST (same steps as section 2)
  photo --> Gemini reads label --> local table lookup --> dose in code --> voice
```

### Why not extract during a request

- Measured on a development Mac on 27 Nov 2026: extracting the three approved-use PDFs took 21.8 s and the banned list 0.5 s, before any download. Loading the CSVs took 5.2 ms and the safety check 0.4 ms.
- An extraction error would reach a farmer with no one having checked it.
- Asking a model to search for a dose at request time would break the rule that the model never supplies a dose.

### Steps

1. **Get the PDF.** A person downloads each new edition. We found no official API, and the official site refused an automated fetch (`403 Forbidden`).
2. **Extract** the rows with the extraction script.
3. **Check automatically.** Reject the run on unread product headings, unrecognised table layouts, litre or kilogram unit mix-ups, doses outside expected ranges, or a sudden drop in row count.
4. **Review.** New bans may be published without waiting, because they only make the app stricter. New or changed doses, and removed bans, need a person to compare them with the PDF.
5. **Publish** by committing the reviewed CSVs and redeploying. Git keeps the history and allows rollback.
6. **Show the date.** Each result states "Official data as on ..." with the edition date.

The app would also load the tables once at startup and keep them in memory, in place of reading them on each request.

If redeploying for each edition becomes a burden, the alternative is to keep versioned data in Cloud Storage and have the app load new versions in the background, keeping the last good one.
