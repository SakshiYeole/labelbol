/**
 * Root single-column farmer workflow application for LabelBol.
 * Use cases: Coordinates the 4-screen mobile-first flow:
 * 1. Opening Kannada / Hindi language selector (plus header switch)
 * 2. Crop, pest, plot size, tank size, and camera bottle photo upload (/api/read-label)
 * 3. Read-only label confirmation (/api/calculate-dose)
 * 4. Deterministic mixing plan or refusal + Kannada/Hindi speech (/api/speak)
 * Displays the mandatory TEST DATA warning banner whenever DATA_DIR !== "data".
 */

import { useEffect, useState } from 'react';
import { FarmInputForm } from './components/FarmInputForm.tsx';
import type { FarmInputValues } from './components/FarmInputForm.tsx';
import { LabelConfirmCard } from './components/LabelConfirmCard.tsx';
import { LanguagePicker } from './components/LanguagePicker.tsx';
import { ResultView } from './components/ResultView.tsx';
import { TestDataBanner } from './components/TestDataBanner.tsx';
import { getStrings } from './i18n/uiStrings.ts';
import type {
  CalculateDoseResponse,
  LabelReading,
  MetadataResponse,
  ReadLabelResponse,
  SignedEnvelope,
  SupportedCrop,
  SupportedLanguage,
} from './shared/types.ts';
import type { ResizedPhoto } from './utils/imageResize.ts';

type FlowStep = 'language' | 'inputs' | 'confirm' | 'result';

const DEFAULT_PESTS: Record<SupportedCrop, string[]> = {
  rice: ['other / not sure'],
  cotton: ['other / not sure'],
};

/**
 * Renders the single-column LabelBol web application.
 */
export default function App() {
  const [language, setLanguage] = useState<SupportedLanguage>('kn');
  const [step, setStep] = useState<FlowStep>('language');

  const [metadata, setMetadata] = useState<MetadataResponse | null>(null);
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

  useEffect(() => {
    let cancelled = false;

    async function fetchMetadata(): Promise<void> {
      try {
        const res = await fetch('/api/metadata');
        const body = await res.json();
        if (!res.ok) {
          if (!cancelled) {
            setServerError(body?.error ?? `Server returned ${res.status}`);
          }
          return;
        }
        if (!cancelled) {
          const typed = body as MetadataResponse;
          setMetadata(typed);
          const initialRiceList = typed.pestsByCrop?.rice ?? DEFAULT_PESTS.rice;
          setPest(initialRiceList[0] ?? 'other / not sure');
          setServerError(null);
        }
      } catch {
        if (!cancelled) {
          setServerError('Unable to reach LabelBol server.');
        }
      }
    }

    void fetchMetadata();
    return () => {
      cancelled = true;
    };
  }, []);

  const strings = getStrings(language);

  /**
   * Selects initial language and advances to the farm input screen.
   */
  function handlePickLanguage(picked: SupportedLanguage): void {
    setLanguage(picked);
    setStep('inputs');
  }

  /**
   * Switches UI language between Kannada and Hindi. If currently viewing a result,
   * re-calculates the signed spoken text in the newly chosen language if the signed
   * label reading is still valid.
   */
  async function handleToggleLanguage(): Promise<void> {
    const nextLang: SupportedLanguage = language === 'kn' ? 'hi' : 'kn';
    setLanguage(nextLang);

    if (step === 'result' && signedReading) {
      setIsBusy(true);
      try {
        const res = await fetch('/api/calculate-dose', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            signedReading,
            crop,
            pest,
            plotAcres,
            tankLitres,
            language: nextLang,
          }),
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
    setCrop(values.crop);
    setPest(values.pest);
    setPlotAcres(values.plotAcres);
    setTankLitres(values.tankLitres);
    setPhoto(values.photo);
    setIsBusy(true);

    try {
      const res = await fetch('/api/read-label', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: values.photo.imageBase64,
          mimeType: values.photo.mimeType,
        }),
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
    setIsBusy(true);

    try {
      const res = await fetch('/api/calculate-dose', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          signedReading,
          crop,
          pest,
          plotAcres,
          tankLitres,
          language,
        }),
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

  return (
    <div className="min-h-screen bg-[#FAF9F5] text-[#141615]">
      <TestDataBanner visible={Boolean(metadata?.isTestData)} />

      <main className="max-w-lg mx-auto px-4 py-6 space-y-5">
        {/* Clean 2-element single-row top bar: Wordmark + Language toggle */}
        <header className="flex items-center justify-between gap-4 border-b border-[#D6D5CE] pb-4">
          <button
            type="button"
            onClick={() => setStep('language')}
            className="text-2xl font-bold tracking-tight text-[#141615] whitespace-nowrap shrink-0 text-left"
          >
            LabelBol
          </button>

          {step !== 'language' && (
            <button
              type="button"
              disabled={isBusy}
              onClick={() => void handleToggleLanguage()}
              className="min-h-[44px] rounded-xl border border-[#D6D5CE] bg-white px-4 py-2 text-sm font-semibold text-[#141615] hover:bg-neutral-100 whitespace-nowrap shrink-0"
            >
              {strings.switchLanguageLabel}
            </button>
          )}
        </header>

        {metadata && !metadata.dataReady && step !== 'language' && (
          <div
            role="status"
            className="rounded-xl border border-[#B45309] bg-[#FFFBEB] p-3.5 text-sm font-medium text-[#92400E]"
          >
            {strings.dataNotReadyBanner}
          </div>
        )}

        {serverError && (
          <section
            role="alert"
            className="rounded-xl border border-[#B91C1C] bg-[#FEF2F2] p-4 text-sm font-medium text-[#991B1B]"
          >
            {serverError}
          </section>
        )}

        {step === 'language' && (
          <LanguagePicker onSelectLanguage={handlePickLanguage} />
        )}

        {step === 'inputs' && (
          <FarmInputForm
            strings={strings}
            pestsByCrop={metadata?.pestsByCrop ?? DEFAULT_PESTS}
            initialCrop={crop}
            initialPest={pest}
            initialPlotAcres={plotAcres}
            initialTankLitres={tankLitres}
            initialPhoto={photo}
            isSubmitting={isBusy}
            onSubmit={handleReadLabelSubmit}
          />
        )}

        {step === 'confirm' && signedReading && photo && (
          <LabelConfirmCard
            strings={strings}
            reading={signedReading.payload}
            photoPreviewUrl={photo.previewDataUrl}
            isCalculating={isBusy}
            onConfirm={handleConfirmReading}
            onRetake={handleRetakePhoto}
          />
        )}

        {step === 'result' && doseResult && (
          <ResultView
            strings={strings}
            result={doseResult}
            onStartOver={handleRetakePhoto}
          />
        )}
      </main>
    </div>
  );
}
