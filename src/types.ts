/**
 * TypeScript types for the React client, mirroring the FastAPI server's JSON.
 * Use cases: API request/response contracts for health, metadata, HMAC-signed
 * label readings, deterministic safety refusals, tank mixing plans, and signed TTS.
 */

export type SupportedLanguage = 'en' | 'kn' | 'hi';

export type SupportedCrop = 'rice' | 'cotton';

export type DoseUnit = 'ml' | 'g';

export type RefusalReasonCode =
  | 'data_unavailable'
  | 'banned_ingredient'
  | 'not_pesticide_label'
  | 'label_unreadable'
  | 'composition_mismatch'
  | 'pest_not_sure'
  | 'unapproved_use'
  | 'invalid_farm_input';

export interface ActiveIngredientReading {
  name: string;
  strength_percent: number;
}

export interface LabelReading {
  is_pesticide_label: boolean;
  is_readable: boolean;
  composition_text: string;
  active_ingredients: ActiveIngredientReading[];
  formulation_code: string;
}

export interface SpeechPayload {
  text: string;
  language: SupportedLanguage;
  needsNativeSpeakerReview: boolean;
}

export interface SignedEnvelope<TPayload> {
  payload: TPayload;
  expiresAt: number;
  signature: string;
}

export interface HealthResponse {
  ok: boolean;
  isProduction: boolean;
  isTestData: boolean;
  hmacConfigured: boolean;
  geminiKeyConfigured: boolean;
}

export interface MetadataResponse {
  isTestData: boolean;
  dataReady: boolean;
  crops: SupportedCrop[];
  pestsByCrop: Record<SupportedCrop, string[]>;
}

export interface ReadLabelRequest {
  imageBase64: string;
  mimeType: string;
}

export interface ReadLabelResponse {
  signedReading: SignedEnvelope<LabelReading>;
}

export interface PartTankPlan {
  waterLitres: number;
  productMin: number;
  productMax: number;
}

export interface WaterMixingPlan {
  waterPerHaLitres: number;
  totalWaterLitres: number;
  tankSizeLitres: number;
  fullTanks: number;
  perFullTankMin: number;
  perFullTankMax: number;
  lastTank: PartTankPlan | null;
  isSpokenPlan: boolean;
}

export interface DoseCalculationResult {
  crop: SupportedCrop;
  pest: string;
  plotAcres: number;
  tankLitres: number;
  doseUnit: DoseUnit;
  doseMinPerHa: number;
  doseMaxPerHa: number;
  totalProductMin: number;
  totalProductMax: number;
  waitingDays: number;
  isGranuleWithoutWater: boolean;
  mixingPlans: WaterMixingPlan[];
  source: string;
}

export interface CalculateDoseRequest {
  signedReading: SignedEnvelope<LabelReading>;
  crop: SupportedCrop;
  pest: string;
  plotAcres: number;
  tankLitres: number;
  language: SupportedLanguage;
}

export interface ApprovedDoseResponse {
  outcome: 'approved';
  isTestData: boolean;
  dose: DoseCalculationResult;
  signedSpeech: SignedEnvelope<SpeechPayload>;
}

export interface RefusedDoseResponse {
  outcome: 'refused';
  isTestData: boolean;
  reasonCode: RefusalReasonCode;
  reasonDetail: string;
  matchedBannedStatus?: string;
  signedSpeech: SignedEnvelope<SpeechPayload>;
}

export type CalculateDoseResponse = ApprovedDoseResponse | RefusedDoseResponse;

export interface SpeakRequest {
  signedSpeech: SignedEnvelope<SpeechPayload>;
}

export interface ParseVoiceRequest {
  audioBase64: string;
  mimeType: string;
  language: SupportedLanguage;
}

export interface ParsedVoiceFields {
  crop: SupportedCrop | null;
  pest: string | null;
  plotAcres: number | null;
  tankLitres: number | null;
  transcript: string;
}

export interface ParseVoiceResponse {
  parsed: ParsedVoiceFields;
}
