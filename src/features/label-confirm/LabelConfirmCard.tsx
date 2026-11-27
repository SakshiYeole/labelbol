/**
 * Step 2 read-only label confirmation view for LabelBol.
 * Use cases: Displays the captured bottle photo alongside the exact English
 * active ingredients, strength percentages, formulation code, and verbatim
 * composition text. Strictly forbids manual editing—only Confirm or Retake Photo.
 */

import { InlineAlert } from '../../components/InlineAlert.tsx';
import type { LocalizedStrings } from '../../i18n/uiStrings.ts';
import type { LabelReading } from '../../types.ts';

export interface LabelConfirmCardProps {
  strings: LocalizedStrings;
  reading: LabelReading;
  photoPreviewUrl: string;
  isCalculating: boolean;
  onConfirm: () => Promise<void>;
  onRetake: () => void;
}

/**
 * Renders the read-only bottle label verification view with Confirm and Retake actions.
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
    <section aria-labelledby="confirm-label-heading" className="space-y-6">
      {/* Section Header */}
      <div className="space-y-1">
        <h2
          id="confirm-label-heading"
          className="text-lg font-semibold tracking-tight text-[var(--text-primary)]"
        >
          {strings.step2Title}
        </h2>
        <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
          {strings.step2Subtitle}
        </p>
      </div>

      {/* Photo Preview */}
      <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-3 flex justify-center">
        <img
          src={photoPreviewUrl}
          alt="Uploaded pesticide bottle label"
          referrerPolicy="no-referrer"
          className="max-h-56 w-auto rounded-[6px] object-contain bg-[var(--bg-surface)]"
        />
      </div>

      {/* Warnings if label was flagged unreadable or non-pesticide */}
      {!reading.is_pesticide_label && (
        <InlineAlert tone="warning" message={strings.notPesticideWarning} />
      )}

      {reading.is_pesticide_label && !reading.is_readable && (
        <InlineAlert tone="warning" message={strings.unreadableWarning} />
      )}

      {/* Read-only English label table (no input elements, no editing) */}
      <dl className="divide-y divide-[var(--border-subtle)] rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        <div className="px-4 py-3.5 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
          <dt className="text-xs font-medium text-[var(--text-muted)] shrink-0">
            {strings.activeIngredientsLabel}
          </dt>
          <dd className="text-sm font-semibold text-[var(--text-primary)] tabular-nums sm:text-right">
            {reading.active_ingredients.length > 0
              ? reading.active_ingredients
                  .map((ing) => `${ing.name} ${ing.strength_percent}%`)
                  .join(' + ')
              : strings.notDetectedValue}
          </dd>
        </div>

        <div className="px-4 py-3.5 flex flex-col gap-1 sm:flex-row sm:items-baseline sm:justify-between sm:gap-4">
          <dt className="text-xs font-medium text-[var(--text-muted)] shrink-0">
            {strings.formulationCodeLabel}
          </dt>
          <dd className="text-sm font-semibold text-[var(--text-primary)] sm:text-right">
            {reading.formulation_code || strings.notDetectedValue}
          </dd>
        </div>

        <div className="px-4 py-3.5 space-y-1.5">
          <dt className="text-xs font-medium text-[var(--text-muted)]">
            {strings.printedCompositionLabel}
          </dt>
          <dd className="rounded-[6px] bg-[var(--bg-subtle)] px-3 py-2 text-xs font-mono text-[var(--text-secondary)] whitespace-pre-wrap break-words leading-5">
            {reading.composition_text || strings.notDetectedValue}
          </dd>
        </div>
      </dl>

      {/* Sticky mobile bottom actions */}
      <div className="sticky bottom-0 z-20 -mx-4 border-t border-[var(--border-subtle)] bg-[var(--bg-sticky)] px-4 py-3 backdrop-blur-md space-y-2 sm:static sm:mx-0 sm:border-t-0 sm:bg-transparent sm:px-0 sm:py-0 sm:backdrop-blur-none">
        <button
          type="button"
          disabled={isCalculating}
          onClick={() => void onConfirm()}
          className="flex min-h-[46px] w-full items-center justify-center rounded-[6px] bg-[var(--accent-primary)] px-5 py-2.5 text-sm font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] active:scale-[0.99] disabled:opacity-50"
        >
          {isCalculating ? strings.calculatingDoseStatus : strings.confirmLabelButton}
        </button>

        <button
          type="button"
          disabled={isCalculating}
          onClick={onRetake}
          className="flex min-h-[44px] w-full items-center justify-center rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-5 py-2 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] disabled:opacity-50"
        >
          {strings.retakePhotoButton}
        </button>
      </div>
    </section>
  );
}
