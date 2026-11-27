/**
 * Domain-separated HMAC-SHA256 signing and verification with expiry.
 * Use cases:
 * 1. /api/read-label signs extracted label readings so /api/calculate-dose
 *    rejects any unsigned, edited, or expired reading.
 * 2. Server-generated Kannada/Hindi template strings are signed so /api/speak
 *    synthesizes only server-generated text and rejects arbitrary client input.
 */

import crypto from 'node:crypto';
import type { SignedEnvelope } from '../src/shared/types.ts';
import { logFunctionCall, logWarn } from './logger.ts';

export type SignatureDomain = 'label-reading' | 'speech-text';

export const MIN_HMAC_SECRET_LENGTH = 32;

export interface VerificationResult {
  valid: boolean;
  reason?: 'missing_secret' | 'malformed' | 'expired' | 'bad_signature';
}

/**
 * Checks whether the configured HMAC secret meets minimum security requirements.
 */
export function isHmacSecretValid(secret: string): boolean {
  return typeof secret === 'string' && secret.trim().length >= MIN_HMAC_SECRET_LENGTH;
}

/**
 * Deterministically serializes JSON values with sorted object keys so canonical
 * HMAC signatures never depend on property insertion order.
 */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== 'object') {
    return JSON.stringify(value);
  }
  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalJson(item)).join(',')}]`;
  }
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  const props = entries.map(
    ([k, v]) => `${JSON.stringify(k)}:${canonicalJson(v)}`,
  );
  return `{${props.join(',')}}`;
}

/**
 * Computes a domain-separated HMAC-SHA256 hex digest over domain, expiresAt, and payload.
 */
function computeDigest(
  domain: SignatureDomain,
  payload: unknown,
  expiresAt: number,
  secret: string,
): Buffer {
  const message = `${domain}:${expiresAt}:${canonicalJson(payload)}`;
  return crypto.createHmac('sha256', secret).update(message, 'utf8').digest();
}

/**
 * Signs a payload under a specific domain with an expiration timestamp.
 * Throws if the HMAC secret is missing or shorter than 32 characters.
 */
export function signPayload<TPayload>(params: {
  domain: SignatureDomain;
  payload: TPayload;
  secret: string;
  ttlMs: number;
  nowMs?: number;
}): SignedEnvelope<TPayload> {
  logFunctionCall('signPayload', { domain: params.domain, ttlMs: params.ttlMs });
  if (!isHmacSecretValid(params.secret)) {
    throw new Error('HMAC_SECRET must be set and at least 32 characters long.');
  }
  const now = params.nowMs ?? Date.now();
  const expiresAt = now + params.ttlMs;
  const signature = computeDigest(
    params.domain,
    params.payload,
    expiresAt,
    params.secret,
  ).toString('hex');

  return {
    payload: params.payload,
    expiresAt,
    signature,
  };
}

/**
 * Verifies a signed envelope using constant-time digest comparison and expiry check.
 */
export function verifySignedPayload<TPayload>(params: {
  domain: SignatureDomain;
  envelope: SignedEnvelope<TPayload> | null | undefined;
  secret: string;
  nowMs?: number;
}): VerificationResult {
  logFunctionCall('verifySignedPayload', { domain: params.domain });

  if (!isHmacSecretValid(params.secret)) {
    logWarn('HMAC secret missing or too short during verification', {
      domain: params.domain,
    });
    return { valid: false, reason: 'missing_secret' };
  }

  const env = params.envelope;
  if (
    !env ||
    typeof env !== 'object' ||
    env.payload === undefined ||
    typeof env.expiresAt !== 'number' ||
    !Number.isFinite(env.expiresAt) ||
    typeof env.signature !== 'string' ||
    !/^[0-9a-f]{64}$/i.test(env.signature)
  ) {
    return { valid: false, reason: 'malformed' };
  }

  const expectedBuf = computeDigest(
    params.domain,
    env.payload,
    env.expiresAt,
    params.secret,
  );
  const providedBuf = Buffer.from(env.signature, 'hex');

  if (
    expectedBuf.byteLength !== providedBuf.byteLength ||
    !crypto.timingSafeEqual(expectedBuf, providedBuf)
  ) {
    logWarn('Rejected invalid HMAC signature', { domain: params.domain });
    return { valid: false, reason: 'bad_signature' };
  }

  const now = params.nowMs ?? Date.now();
  if (now > env.expiresAt) {
    logWarn('Rejected expired HMAC payload', { domain: params.domain });
    return { valid: false, reason: 'expired' };
  }

  return { valid: true };
}
