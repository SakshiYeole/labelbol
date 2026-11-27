/**
 * Centralized server configuration for LabelBol.
 * Use cases: Single source of truth for Gemini model names, CSV data directory,
 * production detection on Cloud Run, HMAC signing secret & TTL, readability gate
 * toggle, upload byte caps, per-IP rate limit, and hourly instance request cap.
 */

export interface AppConfig {
  port: number;
  isProduction: boolean;
  dataDir: string;
  isTestData: boolean;
  geminiApiKey: string;
  hmacSecret: string;
  hmacTtlMs: number;
  labelModel: string;
  decisionModel: string;
  ttsModel: string;
  enableDecisionCheck: boolean;
  perIpMaxRpm: number;
  instanceMaxRequestsPerHour: number;
  maxUploadBytes: number;
}

const DEV_FALLBACK_HMAC_SECRET =
  'dev-only-local-hmac-secret-do-not-use-in-production-32b';

/**
 * Parses a positive integer environment variable, falling back to defaultValue
 * when unset or invalid.
 */
export function parsePositiveInt(raw: string | undefined, defaultValue: number): number {
  if (!raw) {
    return defaultValue;
  }
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : defaultValue;
}

/**
 * Loads application configuration from an environment object (defaults to process.env).
 * Enforces safe defaults and marks whether non-production test data is active.
 */
export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const nodeEnv = (env.NODE_ENV ?? '').trim().toLowerCase();
  const isProduction =
    nodeEnv === 'production' ||
    (nodeEnv !== 'development' &&
      nodeEnv !== 'test' &&
      (env.npm_lifecycle_event === 'start' ||
        Boolean(env.K_SERVICE && env.K_SERVICE.trim())));
  const dataDir = (env.DATA_DIR ?? 'data').trim() || 'data';
  const rawHmacSecret = (env.HMAC_SECRET ?? '').trim();

  // In production, HMAC_SECRET must come from environment secrets (never fallback).
  // In local dev/test, allow a deterministic local secret so local tests work cleanly.
  const hmacSecret = isProduction
    ? rawHmacSecret
    : rawHmacSecret || DEV_FALLBACK_HMAC_SECRET;

  return {
    port: parsePositiveInt(env.PORT, 3000),
    isProduction,
    dataDir,
    isTestData: dataDir !== 'data',
    geminiApiKey: (env.GEMINI_API_KEY ?? '').trim(),
    hmacSecret,
    hmacTtlMs: parsePositiveInt(env.HMAC_TTL_MS, 15 * 60 * 1000),
    labelModel: (env.LABEL_MODEL ?? '').trim() || 'gemini-4-hydrogen',
    decisionModel: (env.DECISION_MODEL ?? '').trim() || 'gemini-decision-1',
    ttsModel: (env.TTS_MODEL ?? '').trim() || 'gemini-3.8-flash-tts',
    enableDecisionCheck:
      (env.ENABLE_DECISION_CHECK ?? 'false').trim().toLowerCase() === 'true',
    perIpMaxRpm: parsePositiveInt(env.PER_IP_MAX_RPM, 60),
    instanceMaxRequestsPerHour: parsePositiveInt(env.INSTANCE_MAX_REQUESTS, 500),
    maxUploadBytes: parsePositiveInt(env.MAX_UPLOAD_BYTES, 4 * 1024 * 1024),
  };
}
