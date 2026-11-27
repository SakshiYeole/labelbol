/**
 * Shared TypeScript interfaces used across the React client and Node.js server.
 * Use cases: API response typing for health, metadata, HMAC-signed envelopes,
 * label readings, safety refusals, and sprayer mixing plans.
 */

export type SupportedLanguage = 'kn' | 'hi';

export type SupportedCrop = 'rice' | 'cotton';

export interface HealthResponse {
  ok: boolean;
  isProduction: boolean;
  isTestData: boolean;
  hmacConfigured: boolean;
}

export interface MetadataResponse {
  isTestData: boolean;
  crops: SupportedCrop[];
  pestsByCrop: Record<SupportedCrop, string[]>;
}

export interface SignedEnvelope<TPayload> {
  payload: TPayload;
  expiresAt: number;
  signature: string;
}
