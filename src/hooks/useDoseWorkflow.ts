/**
 * State and actions for the three-step flow: inputs, label confirmation, result.
 * Loads metadata, reads the label, requests the dose and handles retakes and
 * language changes.
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import type { FarmInputValues } from '@/features/farm-input/FarmInputForm.tsx';
import { getNetworkErrorMessage, readApiJson } from '@/lib/apiError.ts';
import type { ResizedPhoto } from '@/lib/imageResize.ts';
import { getMetadata, postCalculateDose, postReadLabel } from '@/services/api.ts';
import type {
  CalculateDoseResponse,
  LabelReading,
  MetadataResponse,
  ReadLabelResponse,
  SignedEnvelope,
  SupportedCrop,
  SupportedLanguage,
} from '@/types.ts';

export type FlowStep = 'inputs' | 'confirm' | 'result';
type FailedAction = 'metadata' | 'read-label' | 'calculate-dose' | null;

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
  const [serverError, setServerError] = useState<string | null>(null);
  const [failedAction, setFailedAction] = useState<FailedAction>(null);
  const [isErrorRetryable, setIsErrorRetryable] = useState<boolean>(false);

  const [crop, setCrop] = useState<SupportedCrop>('rice');
  const [pest, setPest] = useState<string>('other / not sure');
  const [plotAcres, setPlotAcres] = useState<number>(1);
  const [tankLitres, setTankLitres] = useState<number>(15);
  const [photo, setPhoto] = useState<ResizedPhoto | null>(null);

  const [signedReading, setSignedReading] =
    useState<SignedEnvelope<LabelReading> | null>(null);
  const [doseResult, setDoseResult] = useState<CalculateDoseResponse | null>(null);
  const [isBusy, setIsBusy] = useState<boolean>(false);

  const lastReadLabelValuesRef = useRef<FarmInputValues | null>(null);

  /**
   * Loads available crops, pests, and data-readiness flags from GET /api/metadata.
   */
  const fetchMetadata = useCallback(async (): Promise<void> => {
    try {
      const res = await getMetadata();
      const parsed = await readApiJson<MetadataResponse>(res, 'Could not load metadata');
      if (!parsed.ok) {
        setFailedAction('metadata');
        setIsErrorRetryable(parsed.retryable);
        setServerError(parsed.error);
        return;
      }
      setMetadata(parsed.data);
      setFailedAction(null);
      setIsErrorRetryable(false);
      const initialRiceList = parsed.data.pestsByCrop?.rice ?? DEFAULT_PESTS.rice;
      setPest(initialRiceList[0] ?? 'other / not sure');
      setServerError(null);
    } catch {
      setFailedAction('metadata');
      setIsErrorRetryable(true);
      setServerError(getNetworkErrorMessage('Unable to reach LabelBol server.'));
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
        const parsed = await readApiJson<CalculateDoseResponse>(res, 'Could not update language');
        if (parsed.ok) {
          setDoseResult(parsed.data);
          setServerError(null);
        } else {
          setFailedAction(null);
          setIsErrorRetryable(false);
          setServerError(parsed.error);
        }
      } catch {
        setFailedAction(null);
        setIsErrorRetryable(false);
        setServerError(
          getNetworkErrorMessage('Could not refresh guidance in the selected language.'),
        );
      } finally {
        setIsBusy(false);
      }
    }
  }

  /**
   * Sends the resized bottle photo to POST /api/read-label and advances to read-only confirmation.
   */
  async function handleReadLabelSubmit(values: FarmInputValues): Promise<void> {
    lastReadLabelValuesRef.current = values;
    setServerError(null);
    setFailedAction(null);
    setIsErrorRetryable(false);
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
      const parsed = await readApiJson<ReadLabelResponse>(res, 'Could not read bottle label');
      if (!parsed.ok) {
        setFailedAction('read-label');
        setIsErrorRetryable(parsed.retryable);
        setServerError(parsed.error);
        return;
      }
      setSignedReading(parsed.data.signedReading);
      setStep('confirm');
    } catch {
      setFailedAction('read-label');
      setIsErrorRetryable(true);
      setServerError(
        getNetworkErrorMessage('Network error while reading the label. Please tap Retry.'),
      );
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
    setFailedAction(null);
    setIsErrorRetryable(false);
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
      const parsed = await readApiJson<CalculateDoseResponse>(res, 'Could not verify label reading');
      if (!parsed.ok) {
        setFailedAction(res.status === 403 ? null : 'calculate-dose');
        setIsErrorRetryable(res.status === 403 ? false : parsed.retryable);
        setServerError(parsed.error);
        if (res.status === 403) {
          setSignedReading(null);
          setPhoto(null);
          setStep('inputs');
        }
        return;
      }
      setDoseResult(parsed.data);
      setStep('result');
    } catch {
      setFailedAction('calculate-dose');
      setIsErrorRetryable(true);
      setServerError(
        getNetworkErrorMessage('Network error while calculating dose. Please tap Retry.'),
      );
    } finally {
      setIsBusy(false);
    }
  }

  /**
   * Retries whichever API request last failed with a retryable error.
   */
  async function retryLastFailedAction(): Promise<void> {
    if (isBusy) {
      return;
    }
    if (failedAction === 'metadata') {
      await fetchMetadata();
    } else if (failedAction === 'read-label' && lastReadLabelValuesRef.current) {
      await handleReadLabelSubmit(lastReadLabelValuesRef.current);
    } else if (failedAction === 'calculate-dose') {
      await handleConfirmReading();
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
    setFailedAction(null);
    setIsErrorRetryable(false);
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
    setFailedAction(null);
    setIsErrorRetryable(false);
  }

  return {
    language,
    step,
    metadata,
    canRetryError: Boolean(failedAction && isErrorRetryable && !isBusy),
    serverError,
    crop,
    pest,
    plotAcres,
    tankLitres,
    photo,
    signedReading,
    doseResult,
    isBusy,
    retryLastFailedAction,
    dismissServerError,
    handleLanguageChange,
    handleReadLabelSubmit,
    handleConfirmReading,
    handleRetakePhoto,
    goToInputs,
  };
}
