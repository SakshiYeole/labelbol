# LabelBol project rules

## Stack
* Mobile-first web app: React front end, Python (FastAPI) server, one Cloud Run service. No native app, login or database.
* Starting models: gemini-4-hydrogen (label reading), gemini-decision-1 (readability check), gemini-3.8-flash-tts (speech). Keep them in one config file, overridable by environment variables. These names are valid; do not replace them without my approval. I will choose the final models after testing on the label photos.
* Send Gemini requests with store set to false.
* Limit request rate and upload size.

## Safety rules (never break these)
* The model only reads the label. Plain code calculates every dose.
* Never invent dose, banned-list or label data. Use only the data files.
* If data is missing, the label is unclear, the use is not approved or the ingredient is banned: give no dose, say why, and say "ask your agriculture officer".
* Show what was read from the label and let the farmer confirm it before the dose.
* Spoken Kannada and Hindi come from fixed templates, with numbers filled in by code. Mark them as needing review by a native speaker.
