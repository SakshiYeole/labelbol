/**
 * Structured server logger with automatic redaction of binary media and secrets.
 * Use cases: Auditing function calls and Gemini API invocations (model, prompt,
 * config, structured output) without ever writing image/audio bytes, API keys,
 * HMAC secrets, or personal data to stdout/stderr.
 */

const SENSITIVE_KEY_PATTERN =
  /^(api[_-]?key|gemini[_-]?api[_-]?key|hmac[_-]?secret|secret|signature|authorization|cookie|ip|client[_-]?ip)$/i;

const BINARY_KEY_PATTERN =
  /^(data|image|audio|image[_-]?base64|audio[_-]?base64|inline[_-]?data|wav[_-]?base64)$/i;

const BASE64_LIKE_PATTERN = /^[A-Za-z0-9+/=\s]{256,}$/;
const DATA_URL_PATTERN = /^data:(image|audio|video|application)\/[^;]+;base64,/i;

/**
 * Recursively clones and scrubs an arbitrary value so binary media, secrets,
 * and personal identifiers are replaced with safe placeholders before logging.
 */
export function redactSensitiveData(value: unknown, keyName = ''): unknown {
  if (value === null || value === undefined) {
    return value;
  }

  if (SENSITIVE_KEY_PATTERN.test(keyName)) {
    return '[REDACTED_SECRET]';
  }

  if (BINARY_KEY_PATTERN.test(keyName)) {
    if (typeof value === 'string') {
      return `[STRIPPED_MEDIA:${value.length}_chars]`;
    }
    if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
      return `[STRIPPED_MEDIA:${value.byteLength}_bytes]`;
    }
  }

  if (typeof value === 'string') {
    if (DATA_URL_PATTERN.test(value) || BASE64_LIKE_PATTERN.test(value)) {
      return `[STRIPPED_BASE64:${value.length}_chars]`;
    }
    return value;
  }

  if (Buffer.isBuffer(value) || value instanceof Uint8Array) {
    return `[STRIPPED_BYTES:${value.byteLength}_bytes]`;
  }

  if (Array.isArray(value)) {
    return value.map((item) => redactSensitiveData(item));
  }

  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      out[k] = redactSensitiveData(v, k);
    }
    return out;
  }

  return value;
}

/**
 * Logs a server function call with redacted arguments and optional summary result.
 */
export function logFunctionCall(
  fnName: string,
  details?: Record<string, unknown>,
): void {
  const entry = {
    ts: new Date().toISOString(),
    event: 'fn_call',
    fn: fnName,
    ...(details ? { details: redactSensitiveData(details) } : {}),
  };
  console.log(JSON.stringify(entry));
}

/**
 * Logs a Gemini SDK call (model, prompt/input, config, and output) after stripping
 * all image/audio payloads and secrets.
 */
export function logGeminiCall(params: {
  operation: string;
  model: string;
  prompt: unknown;
  config: unknown;
  output?: unknown;
  error?: string;
}): void {
  const entry = {
    ts: new Date().toISOString(),
    event: 'gemini_call',
    operation: params.operation,
    model: params.model,
    prompt: redactSensitiveData(params.prompt),
    config: redactSensitiveData(params.config),
    ...(params.output !== undefined
      ? { output: redactSensitiveData(params.output) }
      : {}),
    ...(params.error !== undefined ? { error: params.error } : {}),
  };
  console.log(JSON.stringify(entry));
}

/**
 * Logs a structured warning event without exposing secrets or media bytes.
 */
export function logWarn(message: string, details?: Record<string, unknown>): void {
  const entry = {
    ts: new Date().toISOString(),
    event: 'warn',
    message,
    ...(details ? { details: redactSensitiveData(details) } : {}),
  };
  console.warn(JSON.stringify(entry));
}

/**
 * Logs a structured error event without exposing secrets or media bytes.
 */
export function logError(message: string, details?: Record<string, unknown>): void {
  const entry = {
    ts: new Date().toISOString(),
    event: 'error',
    message,
    ...(details ? { details: redactSensitiveData(details) } : {}),
  };
  console.error(JSON.stringify(entry));
}
