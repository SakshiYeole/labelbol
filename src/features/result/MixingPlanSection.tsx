/**
 * One water-per-hectare sprayer mixing plan table for LabelBol.
 * Use cases: Displays deterministic full-tank counts, per-tank product amounts,
 * and optional partial last-tank amounts in a clean hairline key-value table.
 */

import { getFullTanksHeading } from '../../i18n/uiStrings.ts';
import type { LocalizedStrings } from '../../i18n/uiStrings.ts';
import { formatNum, formatRange } from '../../lib/formatDose.ts';
import type { DoseUnit, WaterMixingPlan } from '../../types.ts';

export interface MixingPlanSectionProps {
  plan: WaterMixingPlan;
  doseUnit: DoseUnit;
  strings: LocalizedStrings;
  hasTwoPlans: boolean;
}

/**
 * Renders one water-per-hectare sprayer mixing plan table.
 */
export function MixingPlanSection({
  plan,
  doseUnit,
  strings,
  hasTwoPlans,
}: MixingPlanSectionProps) {
  const heading = !hasTwoPlans
    ? `${strings.waterRateLabel}: ${formatNum(plan.waterPerHaLitres)} ${strings.perHectareSuffix}`
    : plan.isSpokenPlan
      ? strings.higherWaterPlanHeading
      : strings.lowerWaterPlanHeading;

  return (
    <div className="rounded-[8px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] overflow-hidden">
      <div className="border-b border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-4 py-3 flex items-baseline justify-between gap-3">
        <h4 className="text-sm font-semibold text-[var(--text-primary)]">
          {heading}
        </h4>
        <p className="text-xs text-[var(--text-muted)] tabular-nums whitespace-nowrap">
          <span>
            {formatNum(plan.waterPerHaLitres)} {strings.perHectareSuffix}
          </span>
          {plan.isSpokenPlan && (
            <>
              <span aria-hidden="true"> · </span>
              <span className="font-medium text-[var(--accent-selected-text)]">
                {strings.spokenPlanNote}
              </span>
            </>
          )}
        </p>
      </div>

      <dl className="divide-y divide-[var(--border-subtle)] text-sm tabular-nums">
        <div className="flex items-baseline justify-between gap-4 px-4 py-3">
          <dt className="text-[var(--text-secondary)]">
            {strings.totalWaterForPlotLabel}
          </dt>
          <dd className="font-semibold text-[var(--text-primary)]">
            {formatNum(plan.totalWaterLitres)} {strings.litresUnit}
          </dd>
        </div>

        {plan.fullTanks > 0 && (
          <>
            <div className="flex items-baseline justify-between gap-4 px-4 py-3">
              <dt className="text-[var(--text-secondary)]">
                {getFullTanksHeading(plan.fullTanks, strings)} (
                {formatNum(plan.tankSizeLitres)} {strings.litresUnit})
              </dt>
              <dd className="font-semibold text-[var(--text-primary)]">
                {plan.fullTanks}
              </dd>
            </div>
            <div className="flex items-baseline justify-between gap-4 px-4 py-3">
              <dt className="text-[var(--text-secondary)]">
                {strings.eachFullTankMixLabel}
              </dt>
              <dd className="text-[15px] font-semibold text-[var(--accent-selected-text)]">
                {formatRange(plan.perFullTankMin, plan.perFullTankMax, doseUnit)}
              </dd>
            </div>
          </>
        )}

        {plan.lastTank && (
          <div className="flex items-baseline justify-between gap-4 px-4 py-3">
            <dt className="text-[var(--text-secondary)]">
              {strings.lastPartTankLabel} ({formatNum(plan.lastTank.waterLitres)}{' '}
              {strings.litresUnit})
            </dt>
            <dd className="text-[15px] font-semibold text-[var(--accent-selected-text)]">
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
