/**
 * Root single-column layout for LabelBol: header with language dropdown, status
 * banners and the current step (inputs, label confirmation or result).
 * State and actions live in hooks/useDoseWorkflow.ts.
 */

import { LanguagePicker } from './components/LanguagePicker.tsx';
import { TestDataBanner } from './components/TestDataBanner.tsx';
import { FarmInputForm } from './features/farm-input/FarmInputForm.tsx';
import { LabelConfirmCard } from './features/label-confirm/LabelConfirmCard.tsx';
import { ResultView } from './features/result/ResultView.tsx';
import { DEFAULT_PESTS, useDoseWorkflow } from './hooks/useDoseWorkflow.ts';
import { getStrings } from './i18n/uiStrings.ts';

/**
 * Renders the single-column LabelBol web application.
 */
export default function App() {
  const {
    language,
    step,
    metadata,
    serverError,
    crop,
    pest,
    plotAcres,
    tankLitres,
    photo,
    signedReading,
    doseResult,
    isBusy,
    handleLanguageChange,
    handleReadLabelSubmit,
    handleConfirmReading,
    handleRetakePhoto,
    goToInputs,
  } = useDoseWorkflow();

  const strings = getStrings(language);

  return (
    <div className="min-h-screen bg-[#FAF9F5] text-[#141615]">
      <TestDataBanner visible={Boolean(metadata?.isTestData)} />

      <main className="max-w-lg mx-auto px-4 py-6 space-y-5">
        {/* Clean 2-element single-row top bar: Wordmark + Language dropdown */}
        <header className="flex items-center justify-between gap-4 border-b border-[#D6D5CE] pb-4">
          <button
            type="button"
            onClick={goToInputs}
            className="text-2xl font-bold tracking-tight text-[#141615] whitespace-nowrap shrink-0 text-left"
          >
            LabelBol
          </button>

          <LanguagePicker
            language={language}
            label={strings.languageSelectorLabel}
            disabled={isBusy}
            onChange={(nextLang) => void handleLanguageChange(nextLang)}
          />
        </header>

        {metadata && !metadata.dataReady && (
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
