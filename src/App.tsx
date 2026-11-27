/**
 * Root single-column farmer workflow application for LabelBol.
 * Use cases: Coordinates the 3-step industrial agri-tech workflow via useDoseWorkflow:
 * 1. Crop, pest, plot size, sprayer tank, and bottle label photo (/api/read-label)
 * 2. Read-only label confirmation (/api/calculate-dose)
 * 3. Deterministic mixing plan or refusal + signed voice playback (/api/speak)
 * Provides light/dark theme switching, language selection, compact inline error
 * alerts with retry/dismiss, and the mandatory TEST DATA banner when DATA_DIR !== "data".
 */

import { useState } from 'react';
import { InlineAlert } from './components/InlineAlert.tsx';
import { LanguagePicker } from './components/LanguagePicker.tsx';
import { StepIndicator } from './components/StepIndicator.tsx';
import type { ActiveStepNumber } from './components/StepIndicator.tsx';
import { TestDataBanner } from './components/TestDataBanner.tsx';
import { FarmInputForm } from './features/farm-input/FarmInputForm.tsx';
import { LabelConfirmCard } from './features/label-confirm/LabelConfirmCard.tsx';
import { ResultView } from './features/result/ResultView.tsx';
import { DEFAULT_PESTS, useDoseWorkflow } from './hooks/useDoseWorkflow.ts';
import type { FlowStep } from './hooks/useDoseWorkflow.ts';
import { getStrings } from './i18n/uiStrings.ts';

type ThemeMode = 'light' | 'dark';

/**
 * Reads initial dark/light theme preference from the document class set before paint.
 */
function getInitialTheme(): ThemeMode {
  if (typeof document !== 'undefined') {
    return document.documentElement.classList.contains('dark') ? 'dark' : 'light';
  }
  return 'light';
}

/**
 * Maps internal workflow step names to the 1-2-3 StepIndicator number.
 */
function mapStepToNumber(step: FlowStep): ActiveStepNumber {
  if (step === 'confirm') return 2;
  if (step === 'result') return 3;
  return 1;
}

/**
 * Renders the LabelBol web application.
 */
export default function App() {
  const [theme, setTheme] = useState<ThemeMode>(getInitialTheme);
  const [dataNoticeDismissed, setDataNoticeDismissed] = useState<boolean>(false);

  const {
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
    retryMetadata,
    dismissServerError,
    handleLanguageChange,
    handleReadLabelSubmit,
    handleConfirmReading,
    handleRetakePhoto,
    goToInputs,
  } = useDoseWorkflow();

  const strings = getStrings(language);

  /**
   * Toggles light/dark theme on <html> and persists the user's preference.
   */
  function handleToggleTheme(): void {
    const nextTheme: ThemeMode = theme === 'dark' ? 'light' : 'dark';
    setTheme(nextTheme);
    document.documentElement.classList.toggle('dark', nextTheme === 'dark');
    try {
      localStorage.setItem('labelbol-theme', nextTheme);
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      <TestDataBanner visible={Boolean(metadata?.isTestData)} />

      {/* Top Navigation Bar */}
      <header className="border-b border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="mx-auto flex h-14 max-w-xl items-center justify-between gap-4 px-4">
          <button
            type="button"
            onClick={goToInputs}
            className="text-base font-bold tracking-tight text-[var(--text-primary)] whitespace-nowrap shrink-0"
          >
            LabelBol
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={
                theme === 'dark'
                  ? strings.toggleLightModeLabel
                  : strings.toggleDarkModeLabel
              }
              title={
                theme === 'dark'
                  ? strings.toggleLightModeLabel
                  : strings.toggleDarkModeLabel
              }
              className="flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
            >
              {theme === 'dark' ? (
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  aria-hidden="true"
                >
                  <circle cx="8" cy="8" r="3" />
                  <path
                    d="M8 1.5v1.25M8 13.25v1.25M1.5 8h1.25M13.25 8h1.25M3.4 3.4l.9.9M11.7 11.7l.9.9M12.6 3.4l-.9.9M4.3 11.7l-.9.9"
                    strokeLinecap="round"
                  />
                </svg>
              ) : (
                <svg
                  className="h-4 w-4"
                  viewBox="0 0 16 16"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="1.6"
                  aria-hidden="true"
                >
                  <path
                    d="M13.25 9.6A5.25 5.25 0 0 1 6.4 2.75a5.25 5.25 0 1 0 6.85 6.85Z"
                    strokeLinejoin="round"
                  />
                </svg>
              )}
            </button>

            <LanguagePicker
              language={language}
              label={strings.languageSelectorLabel}
              disabled={isBusy}
              onChange={(nextLang) => void handleLanguageChange(nextLang)}
            />
          </div>
        </div>
      </header>

      {/* Main Content Container (4/8px spacing grid) */}
      <main className="mx-auto max-w-xl px-4 pt-5 pb-8 space-y-6">
        <StepIndicator
          currentStep={mapStepToNumber(step)}
          labels={{
            step1: strings.stepCropPlotLabel,
            step2: strings.stepPhotoLabel,
            step3: strings.stepResultLabel,
          }}
        />

        {metadata && !metadata.dataReady && !dataNoticeDismissed && (
          <InlineAlert
            tone="warning"
            message={strings.dataNotReadyBanner}
            dismissLabel={strings.dismissLabel}
            onDismiss={() => setDataNoticeDismissed(true)}
          />
        )}

        {serverError && (
          <InlineAlert
            tone="error"
            message={serverError}
            retryLabel={strings.retryLabel}
            dismissLabel={strings.dismissLabel}
            onRetry={metadataFailed ? () => void retryMetadata() : undefined}
            onDismiss={dismissServerError}
          />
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
