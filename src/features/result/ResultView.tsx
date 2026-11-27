/**
 * Step 3 dose calculation or safety refusal view with signed audio playback for LabelBol.
 * Use cases: Displays deterministic sprayer mixing plans (higher/lower water rates,
 * granules without water, <1 tank, or exact full tanks) OR a semantic refusal notice
 * advising the farmer to ask their agriculture officer, alongside signed voice playback.
 */

import { InlineAlert } from '../../components/InlineAlert.tsx';
import { useSpeechPlayback } from '../../hooks/useSpeechPlayback.ts';
import { formatAcresLabel, formatDaysLabel } from '../../i18n/uiStrings.ts';
import type { LocalizedStrings } from '../../i18n/uiStrings.ts';
import { formatNum, formatRange } from '../../lib/formatDose.ts';
import type { CalculateDoseResponse } from '../../types.ts';
import { MixingPlanSection } from './MixingPlanSection.tsx';

export interface ResultViewProps {
  strings: LocalizedStrings;
  result: CalculateDoseResponse;
  onStartOver: () => void;
}

/**
 * Renders the final approved dose or safety refusal view with signed WAV playback.
 */
export function ResultView({ strings, result, onStartOver }: ResultViewProps) {
  const {
    isLoadingAudio,
    isPlayingAudio,
    audioError,
    handlePlayAudio,
    dismissAudioError,
  } = useSpeechPlayback(result, strings.audioErrorFallback);

  return (
    <div className="space-y-6">
      {/* Spoken Guidance & Audio Control */}
      <section aria-label={strings.spokenGuidanceLabel} className="space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <p className="text-xs font-medium text-[var(--text-muted)]">
            {strings.spokenGuidanceLabel}
            {result.signedSpeech.payload.needsNativeSpeakerReview &&
            strings.nativeReviewNote
              ? ` · ${strings.nativeReviewNote}`
              : ''}
          </p>
        </div>

        <p className="text-[15px] font-medium text-[var(--text-primary)] leading-6">
          {result.signedSpeech.payload.text}
        </p>

        <button
          type="button"
          disabled={isLoadingAudio}
          onClick={() => void handlePlayAudio()}
          className="inline-flex min-h-[44px] w-full sm:w-auto items-center justify-center gap-2 rounded-[6px] bg-[var(--accent-primary)] px-4 py-2.5 text-sm font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] active:scale-[0.99] disabled:opacity-50"
        >
          {isPlayingAudio ? (
            <svg
              className="h-4 w-4 shrink-0"
              viewBox="0 0 16 16"
              fill="currentColor"
              aria-hidden="true"
            >
              <rect x="4" y="4" width="8" height="8" rx="1" />
            </svg>
          ) : (
            <svg
              className="h-4 w-4 shrink-0"
              viewBox="0 0 16 16"
              fill="none"
              stroke="currentColor"
              strokeWidth="1.7"
              aria-hidden="true"
            >
              <path
                d="M3 6.25h2.25L8.75 3.5v9L5.25 9.75H3a.75.75 0 0 1-.75-.75V7A.75.75 0 0 1 3 6.25Z"
                strokeLinejoin="round"
              />
              <path d="M11.25 5.75a3.25 3.25 0 0 1 0 4.5" strokeLinecap="round" />
              <path d="M13 4a5.5 5.5 0 0 1 0 8" strokeLinecap="round" />
            </svg>
          )}
          <span>
            {isLoadingAudio
              ? strings.loadingAudioStatus
              : isPlayingAudio
                ? strings.stopAudioButton
                : strings.playAudioButton}
          </span>
        </button>

        {audioError && (
          <InlineAlert
            tone="error"
            message={audioError}
            retryLabel={strings.retryLabel}
            dismissLabel={strings.dismissLabel}
            onRetry={() => void handlePlayAudio()}
            onDismiss={dismissAudioError}
          />
        )}
      </section>

      {/* Outcome Details: Approved Dose OR Safety Refusal */}
      {result.outcome === 'approved' ? (
        <section
          aria-labelledby="approved-dose-heading"
          className="space-y-5 border-t border-[var(--border-subtle)] pt-6"
        >
          <div className="space-y-1">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--status-success-text)]">
              <svg
                className="h-4 w-4 shrink-0 text-[var(--status-success-icon)]"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                aria-hidden="true"
              >
                <circle cx="8" cy="8" r="6.25" />
                <path
                  d="M5.25 8.25 7.25 10.25 11 6.25"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              </svg>
              <span>{strings.approvedStatusBadge}</span>
            </div>

            <h3
              id="approved-dose-heading"
              className="text-lg font-semibold tracking-tight text-[var(--text-primary)]"
            >
              {strings.approvedHeading}
            </h3>

            <p className="text-xs text-[var(--text-muted)] tabular-nums">
              <span>{strings.crops[result.dose.crop]}</span>
              <span aria-hidden="true"> · </span>
              <span>{result.dose.pest}</span>
              <span aria-hidden="true"> · </span>
              <span>
                {formatAcresLabel(Number(formatNum(result.dose.plotAcres)), strings)}
              </span>
            </p>
          </div>

          {/* Primary KPI Summary Strip */}
          <dl className="grid grid-cols-2 gap-3 tabular-nums">
            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 space-y-1">
              <dt className="text-xs font-medium text-[var(--text-muted)]">
                {strings.totalProductLabel}
              </dt>
              <dd className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                {formatRange(
                  result.dose.totalProductMin,
                  result.dose.totalProductMax,
                  result.dose.doseUnit,
                )}
              </dd>
            </div>

            <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-4 space-y-1">
              <dt className="text-xs font-medium text-[var(--text-muted)]">
                {strings.waitingPeriodLabel}
              </dt>
              <dd className="text-xl sm:text-2xl font-bold tracking-tight text-[var(--text-primary)]">
                {formatDaysLabel(result.dose.waitingDays, strings)}
              </dd>
            </div>
          </dl>

          {result.dose.isGranuleWithoutWater ? (
            <InlineAlert tone="warning" message={strings.granuleNoWaterNotice} />
          ) : (
            <div className="space-y-3">
              {result.dose.mixingPlans.map((plan) => (
                <MixingPlanSection
                  key={plan.waterPerHaLitres}
                  plan={plan}
                  doseUnit={result.dose.doseUnit}
                  strings={strings}
                  hasTwoPlans={result.dose.mixingPlans.length > 1}
                />
              ))}
            </div>
          )}

          <p className="text-xs text-[var(--text-muted)]">
            {strings.sourcePrefix}: {result.dose.source}
          </p>
        </section>
      ) : (
        <section
          role="alert"
          aria-labelledby="refused-dose-heading"
          className="border-t border-[var(--border-subtle)] pt-6"
        >
          <div className="rounded-[8px] border border-[var(--status-error-border)] bg-[var(--status-error-bg)] p-4 space-y-2.5">
            <div className="flex items-center gap-2 text-xs font-semibold text-[var(--status-error-text)]">
              <svg
                className="h-4 w-4 shrink-0 text-[var(--status-error-icon)]"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.8"
                aria-hidden="true"
              >
                <circle cx="8" cy="8" r="6.25" />
                <path d="M5.75 5.75l4.5 4.5M10.25 5.75l-4.5 4.5" strokeLinecap="round" />
              </svg>
              <span>{strings.refusedStatusBadge}</span>
            </div>

            <h3
              id="refused-dose-heading"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              {strings.refusedHeading}
            </h3>

            <p className="text-sm font-medium text-[var(--text-primary)]">
              {strings.refusalReasonTitles[result.reasonCode]}
            </p>

            <p className="text-sm text-[var(--text-secondary)] leading-5">
              {result.reasonDetail}
            </p>

            <p className="pt-1 text-sm font-semibold text-[var(--status-error-text)]">
              {strings.askOfficerCallout}
            </p>
          </div>
        </section>
      )}

      {/* Check Another Bottle Action */}
      <div className="border-t border-[var(--border-subtle)] pt-4">
        <button
          type="button"
          onClick={onStartOver}
          className="flex min-h-[44px] w-full items-center justify-center rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-5 py-2.5 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-subtle)]"
        >
          {strings.startOverButton}
        </button>
      </div>
    </div>
  );
}
