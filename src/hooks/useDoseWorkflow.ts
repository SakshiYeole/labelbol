/**
 * State and actions for the three-step flow: inputs, label confirmation, result.
 * Loads metadata, reads the label, requests the dose and handles retakes and
 * language changes.
 */

import { useCallback, useEffect, useState } from 'react';
import type { FarmInputValues } from '../features/farm-input/FarmInputForm.tsx';
import type { ResizedPhoto } from '../lib/imageResize.ts';
import { getMetadata, postCalculateDose, postReadLabel } from '../services/api.ts';
import type {
  CalculateDoseResponse,
  LabelReading,
  MetadataResponse,
  ReadLabelResponse,
  SignedEnvelope,
  SupportedCrop,
  SupportedLanguage,
} from '../types.ts';

export type FlowStep = 'inputs' | 'confirm' | 'result';

export const DEFAULT_PESTS: Record<SupportedCrop, string[]> = {
  rice: ['other / not sure'],
  cotton: ['other / not sure'],
};

/**
 * Manages the 3-step farmer workflow state and backend API requests.
 */
export function useDoseWorkflow() {
  const [language, setLanguage] = useState<SupportedLanguage>('en');
  const [step, setStep] = useState<FlowStep>('inputs');

  const [metadata, setMetadata] = useState<MetadataResponse | null>(null);
  const [metadataFailed, setMetadataFailed] = useState<boolean>(false);
  const [serverError, setServerError] = useState<string | null>(null);

  const [crop, setCrop] = useState<SupportedCrop>('rice');
  const [pest, setPest] = useState<string>('other / not sure');
  const [plotAcres, setPlotAcres] = useState<number>(1);
  const [tankLitres, setTankLitres] = useState<number>(15);
  const [photo, setPhoto] = useState<ResizedPhoto | null>(null);

  const [signedReading, setSignedReading] =
    useState<SignedEnvelope<LabelReading> | null>(null);
  const [doseResult, setDoseResult] = useState<CalculateDoseResponse | null>(null);
  const [isBusy, setIsBusy] = useState<boolean>(false);

  /**
   * Loads available crops, pests, and data-readiness flags from GET /api/metadata.
   */
  const fetchMetadata = useCallback(async (): Promise<void> => {
    try {
      const res = await getMetadata();
      const body = await res.json();
      if (!res.ok) {
        setMetadataFailed(true);
        setServerError(body?.error ?? `Server returned ${res.status}`);
        return;
      }
      const typed = body as MetadataResponse;
      setMetadata(typed);
      setMetadataFailed(false);
      const initialRiceList = typed.pestsByCrop?.rice ?? DEFAULT_PESTS.rice;
      setPest(initialRiceList[0] ?? 'other / not sure');
      setServerError(null);
    } catch {
      setMetadataFailed(true);
      setServerError('Unable to reach LabelBol server.');
    }
  }, []);

  useEffect(() => {
    void fetchMetadata();
  }, [fetchMetadata]);

  /**
   * Switches UI language (English, Kannada, or Hindi). If currently viewing a result,
   * re-calculates the signed spoken text in the newly chosen language if the signed
   * label reading is still valid.
   */
  async function handleLanguageChange(nextLang: SupportedLanguage): Promise<void> {
    if (nextLang === language) {
      return;
    }
    setLanguage(nextLang);

    if (step === 'result' && signedReading) {
      setIsBusy(true);
      try {
        const res = await postCalculateDose({
          signedReading,
          crop,
          pest,
          plotAcres,
          tankLitres,
          language: nextLang,
        });
        const body = await res.json();
        if (res.ok) {
          setDoseResult(body as CalculateDoseResponse);
        }
      } catch {
        // Keep existing screen if network refresh fails
      } finally {
        setIsBusy(false);
      }
    }
  }

  /**
   * Sends the resized bottle photo to POST /api/read-label and advances to read-only confirmation.
   */
  async function handleReadLabelSubmit(values: FarmInputValues): Promise<void> {
    setServerError(null);
    setMetadataFailed(false);
    setCrop(values.crop);
    setPest(values.pest);
    setPlotAcres(values.plotAcres);
    setTankLitres(values.tankLitres);
    setPhoto(values.photo);
    setIsBusy(true);

    try {
      const res = await postReadLabel({
        imageBase64: values.photo.imageBase64,
        mimeType: values.photo.mimeType,
      });
      const body = await res.json();
      if (!res.ok) {
        setServerError(body?.error ?? 'Could not read bottle label.');
        return;
      }
      const typed = body as ReadLabelResponse;
      setSignedReading(typed.signedReading);
      setStep('confirm');
    } catch {
      setServerError('Network error while reading the label. Please try again.');
    } finally {
      setIsBusy(false);
    }
  }

  /**
   * Submits the farmer-confirmed HMAC-signed reading to POST /api/calculate-dose.
   */
  async function handleConfirmReading(): Promise<void> {
    if (!signedReading) {
      setStep('inputs');
      return;
    }
    setServerError(null);
    setMetadataFailed(false);
    setIsBusy(true);

    try {
      const res = await postCalculateDose({
        signedReading,
        crop,
        pest,
        plotAcres,
        tankLitres,
        language,
      });
      const body = await res.json();
      if (!res.ok) {
        setServerError(body?.error ?? 'Could not verify label reading.');
        if (res.status === 403) {
          setSignedReading(null);
          setPhoto(null);
          setStep('inputs');
        }
        return;
      }
      setDoseResult(body as CalculateDoseResponse);
      setStep('result');
    } catch {
      setServerError('Network error while calculating dose. Please try again.');
    } finally {
      setIsBusy(false);
    }
  }

  /**
   * Discards the current photo and label reading so the farmer can take a fresh photo.
   */
  function handleRetakePhoto(): void {
    setSignedReading(null);
    setDoseResult(null);
    setPhoto(null);
    setServerError(null);
    setStep('inputs');
  }

  /**
   * Returns to the input screen without discarding what was entered.
   */
  function goToInputs(): void {
    setStep('inputs');
  }

  /**
   * Dismisses the current server error alert banner.
   */
  function dismissServerError(): void {
    setServerError(null);
  }

  return {
    language,
    step,
    metadata,
    metadataFailed,
    serverError,
    crop,
    pest,
    plotAcres,
    tankLitres,
    photo,
    signedReading,
    doseResult,
    isBusy,
    retryMetadata: fetchMetadata,
    dismissServerError,
    handleLanguageChange,
    handleReadLabelSubmit,
    handleConfirmReading,
    handleRetakePhoto,
    goToInputs,
  };
}
