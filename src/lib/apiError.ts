/**
 * Shared HTTP API error parser for the LabelBol React client.
 * Use cases: Safely reads JSON or non-JSON responses from FastAPI routes
 * (/api/metadata, /api/parse-voice, /api/read-label, /api/calculate-dose,
 * /api/speak) so every error surfaces the real server message, status, and
 * whether the user can retry—never silently masking HTML or 503 responses.
 */

export interface ApiErrorInfo {
  error: string;
  errorCode?: string;
  retryable: boolean;
  status: number;
}

export type ApiJsonResult<T> =
  | { ok: true; data: T }
  | ({ ok: false } & ApiErrorInfo);

/**
 * Returns an offline-aware error message when fetch() rejects at the network layer.
 */
export function getNetworkErrorMessage(fallback: string): string {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return 'No internet connection. Please check your mobile data and tap Retry.';
  }
  return fallback;
}

/**
 * Extracts a structured, plain-language error from any non-OK or non-JSON HTTP Response.
 */
export async function readApiError(
  res: Response,
  fallbackError: string,
): Promise<ApiErrorInfo> {
  const contentType = res.headers.get('content-type') ?? '';
  const isJson = contentType.toLowerCase().includes('application/json');
  const defaultRetryable = res.status === 429 || res.status >= 500;

  if (!isJson) {
    if (res.ok) {
      return {
        error:
          'LabelBol API is not running on this host (received HTML instead of JSON). Deploy via the Dockerfile on Cloud Run so FastAPI serves /api/*.',
        errorCode: 'non_json_response',
        retryable: false,
        status: res.status,
      };
    }
    return {
      error: `Server returned HTTP ${res.status} without JSON. Please wait a moment and tap Retry.`,
      errorCode: `http_${res.status}`,
      retryable: defaultRetryable,
      status: res.status,
    };
  }

  let body: unknown;
  try {
    body = await res.json();
  } catch {
    return {
      error: `Server returned invalid JSON (HTTP ${res.status}).`,
      errorCode: 'invalid_json',
      retryable: defaultRetryable,
      status: res.status,
    };
  }

  const record =
    typeof body === 'object' && body !== null
      ? (body as { error?: unknown; errorCode?: unknown; retryable?: unknown })
      : null;

  const message =
    record && typeof record.error === 'string' && record.error.trim()
      ? record.error.trim()
      : `${fallbackError} (HTTP ${res.status})`;

  const errorCode =
    record && typeof record.errorCode === 'string' && record.errorCode.trim()
      ? record.errorCode.trim()
      : undefined;

  const retryable =
    record && typeof record.retryable === 'boolean'
      ? record.retryable
      : defaultRetryable;

  return {
    error: message,
    errorCode,
    retryable,
    status: res.status,
  };
}

/**
 * Safely parses an expected JSON API Response into typed data or structured error info.
 */
export async function readApiJson<T>(
  res: Response,
  fallbackError: string,
): Promise<ApiJsonResult<T>> {
  const contentType = res.headers.get('content-type') ?? '';
  const isJson = contentType.toLowerCase().includes('application/json');

  if (!res.ok || !isJson) {
    const info = await readApiError(res, fallbackError);
    return { ok: false, ...info };
  }

  try {
    const data = (await res.json()) as T;
    return { ok: true, data };
  } catch {
    return {
      ok: false,
      error: `Server returned invalid JSON (HTTP ${res.status}).`,
      errorCode: 'invalid_json',
      retryable: true,
      status: res.status,
    };
  }
}
