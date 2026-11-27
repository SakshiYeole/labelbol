/**
 * Step 3 dose calculation or safety refusal view with audio playback for LabelBol.
 * Use cases: Displays either the deterministic tank-by-tank mixing plans (separate
 * cards for higher and lower water rates, granules without water, <1 tank, or exact
 * full tanks) OR the safety refusal alert with "ask your agriculture officer", plus
 * the fixed Kannada/Hindi text and Play Audio button backed by POST /api/speak.
 */

import { useEffect, useRef, useState } from 'react';
import type { LocalizedStrings } from '../i18n/uiStrings.ts';
import type {
  CalculateDoseResponse,
  DoseUnit,
  WaterMixingPlan,
} from '../shared/types.ts';

export interface ResultViewProps {
  strings: LocalizedStrings;
  result: CalculateDoseResponse;
  onStartOver: () => void;
}

/**
 * Formats a rounded number without a trailing ".0".
 */
function formatNum(value: number): string {
  const fixed = value.toFixed(1);
  return fixed.endsWith('.0') ? fixed.slice(0, -2) : fixed;
}

/**
 * Formats a single product dose or min–max range with its English unit (ml or g).
 */
function formatRange(minVal: number, maxVal: number, unit: DoseUnit): string {
  if (Math.abs(maxVal - minVal) < 1e-6) {
    return `${formatNum(minVal)} ${unit}`;
  }
  return `${formatNum(minVal)} – ${formatNum(maxVal)} ${unit}`;
}

/**
 * Renders one water-per-hectare sprayer mixing plan card.
 */
function MixingPlanSection({
  plan,
  doseUnit,
  strings,
  hasTwoPlans,
}: {
  plan: WaterMixingPlan;
  doseUnit: DoseUnit;
  strings: LocalizedStrings;
  hasTwoPlans: boolean;
}) {
  const heading = !hasTwoPlans
    ? `${strings.waterRateLabel}: ${formatNum(plan.waterPerHaLitres)} ${strings.perHectareSuffix}`
    : plan.isSpokenPlan
      ? strings.higherWaterPlanHeading
      : strings.lowerWaterPlanHeading;

  return (
    <div className="rounded-xl border border-[#D6D5CE] bg-[#FAF9F5] p-4 space-y-3 tabular-nums">
      <div className="space-y-0.5 border-b border-[#E5E4DE] pb-2.5">
        <h4 className="text-base font-bold text-[#141615]">{heading}</h4>
        <p className="text-xs text-neutral-600">
          <span>
            {formatNum(plan.waterPerHaLitres)} {strings.perHectareSuffix}
          </span>
          {plan.isSpokenPlan && (
            <>
              <span aria-hidden="true"> · </span>
              <span className="font-medium text-[#1B5E3A]">
                {strings.spokenPlanNote}
              </span>
            </>
          )}
        </p>
      </div>

      <dl className="space-y-2 text-sm">
        <div className="flex items-baseline justify-between gap-4">
          <dt className="text-neutral-700">{strings.totalWaterForPlotLabel}</dt>
          <dd className="font-bold text-[#141615]">
            {formatNum(plan.totalWaterLitres)} L
          </dd>
        </div>

        {plan.fullTanks > 0 && (
          <>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-neutral-700">
                {strings.fullTanksLabel} ({formatNum(plan.tankSizeLitres)} L)
              </dt>
              <dd className="font-bold text-[#141615]">{plan.fullTanks}</dd>
            </div>
            <div className="flex items-baseline justify-between gap-4">
              <dt className="text-neutral-700">{strings.eachFullTankMixLabel}</dt>
              <dd className="font-bold text-[#1B5E3A] text-base">
                {formatRange(plan.perFullTankMin, plan.perFullTankMax, doseUnit)}
              </dd>
            </div>
          </>
        )}

        {plan.lastTank && (
          <div className="flex items-baseline justify-between gap-4 pt-1 border-t border-[#E5E4DE]">
            <dt className="text-neutral-700">
              {strings.lastPartTankLabel} ({formatNum(plan.lastTank.waterLitres)} L)
            </dt>
            <dd className="font-bold text-[#1B5E3A] text-base">
              {formatRange(
                plan.lastTank.productMin,
                plan.lastTank.productMax,
                doseUnit,
              )}
            </dd>
          </div>
        )}
      </dl>
    </div>
  );
}

/**
 * Renders the final approved dose or safety refusal view with signed TTS playback.
 */
export function ResultView({ strings, result, onStartOver }: ResultViewProps) {
  const [isLoadingAudio, setIsLoadingAudio] = useState<boolean>(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState<boolean>(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [cachedAudioUrl, setCachedAudioUrl] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setCachedAudioUrl(null);
    setIsPlayingAudio(false);
    setAudioError(null);
  }, [result]);

  useEffect(() => {
    // Cleanup any playing audio and object URL when audio changes or component unmounts
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (cachedAudioUrl) {
        URL.revokeObjectURL(cachedAudioUrl);
      }
    };
  }, [cachedAudioUrl]);

  /**
   * Stops currently playing speech audio, if any.
   */
  function stopPlayback(): void {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setIsPlayingAudio(false);
    }
  }

  /**
   * Requests WAV audio from POST /api/speak using the server-signed speech envelope
   * and plays it in the browser.
   */
  async function handlePlayAudio(): Promise<void> {
    if (isPlayingAudio) {
      stopPlayback();
      return;
    }

    setAudioError(null);

    try {
      let objectUrl = cachedAudioUrl;
      if (!objectUrl) {
        setIsLoadingAudio(true);
        const res = await fetch('/api/speak', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ signedSpeech: result.signedSpeech }),
        });

        if (!res.ok) {
          throw new Error(`TTS returned ${res.status}`);
        }

        const wavBlob = await res.blob();
        objectUrl = URL.createObjectURL(wavBlob);
        setCachedAudioUrl(objectUrl);
      }

      const player = new Audio(objectUrl);
      audioRef.current = player;
      player.onended = () => setIsPlayingAudio(false);
      player.onerror = () => {
        setIsPlayingAudio(false);
        setAudioError(strings.audioErrorFallback);
      };
      setIsPlayingAudio(true);
      await player.play();
    } catch {
      setIsPlayingAudio(false);
      setAudioError(strings.audioErrorFallback);
    } finally {
      setIsLoadingAudio(false);
    }
  }

  return (
    <div className="space-y-5">
      {/* Spoken Kannada/Hindi text + Play Audio button (always shown at top of result) */}
      <section
        aria-label={strings.spokenGuidanceLabel}
        className="rounded-2xl border border-[#D6D5CE] bg-white p-5 space-y-4"
      >
        <div className="space-y-1">
          <p className="text-xs font-medium text-neutral-600">
            {strings.spokenGuidanceLabel}
            {result.signedSpeech.payload.needsNativeSpeakerReview && strings.nativeReviewNote
              ? ` · ${strings.nativeReviewNote}`
              : ''}
          </p>
          <p className="text-lg font-semibold text-[#141615] leading-relaxed">
            {result.signedSpeech.payload.text}
          </p>
        </div>

        <button
          type="button"
          disabled={isLoadingAudio}
          onClick={() => void handlePlayAudio()}
          className="min-h-[52px] w-full rounded-xl bg-[#1B5E3A] px-5 py-3 text-base font-bold text-white hover:bg-[#154A2E] disabled:opacity-60 transition-colors"
        >
          {isLoadingAudio
            ? strings.loadingAudioStatus
            : isPlayingAudio
              ? strings.stopAudioButton
              : strings.playAudioButton}
        </button>

        {audioError && (
          <p role="alert" className="text-sm text-[#991B1B] font-medium">
            {audioError}
          </p>
        )}
      </section>

      {/* Outcome Details: Approved Dose OR Safety Refusal */}
      {result.outcome === 'approved' ? (
        <section
          aria-labelledby="approved-dose-heading"
          className="rounded-2xl border border-[#1B5E3A] bg-white p-5 space-y-5"
        >
          <div className="space-y-1 border-b border-[#E5E4DE] pb-3">
            <h3
              id="approved-dose-heading"
              className="text-lg font-bold text-[#1B5E3A]"
            >
              {strings.approvedHeading}
            </h3>
            <p className="text-sm text-neutral-700 tabular-nums">
              <span>{strings.crops[result.dose.crop]}</span>
              <span aria-hidden="true"> · </span>
              <span>{result.dose.pest}</span>
              <span aria-hidden="true"> · </span>
              <span>
                {formatNum(result.dose.plotAcres)} {strings.acresUnit}
              </span>
            </p>
          </div>

          {/* Primary Total Product & Waiting Period */}
          <dl className="grid grid-cols-2 gap-3 tabular-nums">
            <div className="rounded-xl border border-[#D6D5CE] bg-[#FAF9F5] p-3.5 space-y-1">
              <dt className="text-xs text-neutral-600">{strings.totalProductLabel}</dt>
              <dd className="text-xl font-bold text-[#141615]">
                {formatRange(
                  result.dose.totalProductMin,
                  result.dose.totalProductMax,
                  result.dose.doseUnit,
                )}
              </dd>
            </div>

            <div className="rounded-xl border border-[#D6D5CE] bg-[#FAF9F5] p-3.5 space-y-1">
              <dt className="text-xs text-neutral-600">{strings.waitingPeriodLabel}</dt>
              <dd className="text-xl font-bold text-[#141615]">
                {Math.round(result.dose.waitingDays)} {strings.daysUnit}
              </dd>
            </div>
          </dl>

          {result.dose.isGranuleWithoutWater ? (
            <div className="rounded-xl border border-[#B45309] bg-[#FFFBEB] p-4 text-sm font-semibold text-[#92400E]">
              {strings.granuleNoWaterNotice}
            </div>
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

          <p className="text-xs text-neutral-600">
            {strings.sourcePrefix}: {result.dose.source}
          </p>
        </section>
      ) : (
        <section
          role="alert"
          aria-labelledby="refused-dose-heading"
          className="rounded-2xl border border-[#B91C1C] bg-[#FEF2F2] p-5 space-y-3"
        >
          <h3
            id="refused-dose-heading"
            className="text-lg font-bold text-[#991B1B]"
          >
            {strings.refusedHeading}
          </h3>
          <p className="text-base font-semibold text-[#141615]">
            {strings.refusalReasonTitles[result.reasonCode]}
          </p>
          <p className="text-sm text-neutral-800">{result.reasonDetail}</p>
          <p className="pt-1 text-base font-bold text-[#991B1B]">
            {strings.askOfficerCallout}
          </p>
        </section>
      )}

      <button
        type="button"
        onClick={onStartOver}
        className="min-h-[50px] w-full rounded-xl border border-[#D6D5CE] bg-white px-5 py-3 text-base font-semibold text-[#141615] hover:bg-neutral-100 transition-colors"
      >
        {strings.startOverButton}
      </button>
    </div>
  );
}
