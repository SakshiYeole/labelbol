/**
 * Step 2 read-only label confirmation card for LabelBol.
 * Use cases: Displays the exact English composition text, active ingredients
 * with strength percentages, and formulation code read from the bottle photo.
 * Strictly forbids manual editing—the farmer can only Confirm or Retake Photo.
 */

import type { LocalizedStrings } from '../i18n/uiStrings.ts';
import type { LabelReading } from '../shared/types.ts';

export interface LabelConfirmCardProps {
  strings: LocalizedStrings;
  reading: LabelReading;
  photoPreviewUrl: string;
  isCalculating: boolean;
  onConfirm: () => Promise<void>;
  onRetake: () => void;
}

/**
 * Renders the read-only extracted bottle label summary with Confirm and Retake actions.
 */
export function LabelConfirmCard({
  strings,
  reading,
  photoPreviewUrl,
  isCalculating,
  onConfirm,
  onRetake,
}: LabelConfirmCardProps) {
  return (
    <section
      aria-labelledby="confirm-label-heading"
      className="rounded-2xl border border-[#D6D5CE] bg-white p-5 space-y-5"
    >
      <div className="space-y-1.5">
        <h2
          id="confirm-label-heading"
          className="text-lg font-bold text-[#141615]"
        >
          {strings.step2Title}
        </h2>
        <p className="text-sm text-neutral-700 leading-relaxed">
          {strings.step2Subtitle}
        </p>
      </div>

      {/* Photo thumbnail */}
      <div className="rounded-xl border border-[#D6D5CE] bg-[#FAF9F5] p-3 flex justify-center">
        <img
          src={photoPreviewUrl}
          alt="Uploaded pesticide bottle label"
          referrerPolicy="no-referrer"
          className="max-h-56 w-auto rounded-lg object-contain bg-white"
        />
      </div>

      {/* Warnings if label was flagged unreadable or non-pesticide */}
      {!reading.is_pesticide_label && (
        <div
          role="alert"
          className="rounded-xl border border-[#B45309] bg-[#FFFBEB] p-3.5 text-sm font-medium text-[#92400E]"
        >
          {strings.notPesticideWarning}
        </div>
      )}

      {reading.is_pesticide_label && !reading.is_readable && (
        <div
          role="alert"
          className="rounded-xl border border-[#B45309] bg-[#FFFBEB] p-3.5 text-sm font-medium text-[#92400E]"
        >
          {strings.unreadableWarning}
        </div>
      )}

      {/* Read-only English label fields (no input elements, no editing) */}
      <dl className="divide-y divide-[#E5E4DE] rounded-xl border border-[#D6D5CE] bg-[#FAF9F5]">
        <div className="p-4 space-y-1">
          <dt className="text-xs font-medium text-neutral-600">
            {strings.activeIngredientsLabel}
          </dt>
          <dd className="text-base font-bold text-[#141615] tabular-nums">
            {reading.active_ingredients.length > 0
              ? reading.active_ingredients
                  .map((ing) => `${ing.name} ${ing.strength_percent}%`)
                  .join(' + ')
              : strings.notDetectedValue}
          </dd>
        </div>

        <div className="p-4 space-y-1">
          <dt className="text-xs font-medium text-neutral-600">
            {strings.formulationCodeLabel}
          </dt>
          <dd className="text-base font-bold text-[#141615]">
            {reading.formulation_code || strings.notDetectedValue}
          </dd>
        </div>

        <div className="p-4 space-y-1">
          <dt className="text-xs font-medium text-neutral-600">
            {strings.printedCompositionLabel}
          </dt>
          <dd className="text-sm font-mono text-neutral-800 whitespace-pre-wrap break-words">
            {reading.composition_text || strings.notDetectedValue}
          </dd>
        </div>
      </dl>

      <div className="space-y-3 pt-1">
        <button
          type="button"
          disabled={isCalculating}
          onClick={() => void onConfirm()}
          className="min-h-[54px] w-full rounded-xl bg-[#1B5E3A] px-5 py-3.5 text-base font-bold text-white hover:bg-[#154A2E] disabled:opacity-60 transition-colors"
        >
          {isCalculating ? strings.calculatingDoseStatus : strings.confirmLabelButton}
        </button>

        <button
          type="button"
          disabled={isCalculating}
          onClick={onRetake}
          className="min-h-[50px] w-full rounded-xl border border-[#D6D5CE] bg-white px-5 py-3 text-base font-semibold text-[#141615] hover:bg-neutral-100 disabled:opacity-60 transition-colors"
        >
          {strings.retakePhotoButton}
        </button>
      </div>
    </section>
  );
}
