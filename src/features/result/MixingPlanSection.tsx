/**
 * One water-per-hectare sprayer mixing plan card.
 */

import type { LocalizedStrings } from '../../i18n/uiStrings.ts';
import { formatNum, formatRange } from '../../lib/formatDose.ts';
import type { DoseUnit, WaterMixingPlan } from '../../types.ts';

/**
 * Renders one water-per-hectare sprayer mixing plan card.
 */
export function MixingPlanSection({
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
