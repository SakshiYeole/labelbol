/**
 * Pure deterministic pesticide dose and sprayer-tank calculator for LabelBol.
 * Use cases: Converts plot acres to hectares (1 ha = 2.47105 acres), computes
 * unrounded totals and tank plans, rounds product amounts strictly DOWN to 0.1
 * (never up) and water to 1 decimal, keeps min/max water plans completely
 * separate, handles plots requiring less than 1 tank, exact full-tank multiples
 * without a part tank, dose ranges, and waterless granules.
 */

import type {
  DoseCalculationResult,
  PartTankPlan,
  WaterMixingPlan,
} from '../src/shared/types.ts';
import type { ApprovedUseRow } from './csvLoader.ts';
import { logFunctionCall } from './logger.ts';

export const ACRES_PER_HECTARE = 2.47105;

/**
 * Rounds a product amount strictly DOWN to 0.1 (never up), compensating only for
 * IEEE-754 binary floating-point representation noise (~1e-15 via 1e-12 epsilon).
 */
export function floorProductToTenths(value: number): number {
  if (value <= 0) {
    return 0;
  }
  return Math.floor((value + 1e-12) * 10) / 10;
}

/**
 * Rounds a water volume in litres to 1 decimal place.
 */
export function roundWaterToTenths(value: number): number {
  if (value <= 0) {
    return 0;
  }
  return Math.round(value * 10) / 10;
}

/**
 * Builds a single sprayer mixing plan for one water-per-hectare rate using
 * unrounded intermediate values throughout.
 */
function buildSingleWaterPlan(params: {
  waterPerHaLitres: number;
  doseMinPerHa: number;
  doseMaxPerHa: number;
  plotHectares: number;
  tankLitres: number;
  isSpokenPlan: boolean;
}): WaterMixingPlan {
  const {
    waterPerHaLitres,
    doseMinPerHa,
    doseMaxPerHa,
    plotHectares,
    tankLitres,
    isSpokenPlan,
  } = params;

  const totalWaterUnrounded = waterPerHaLitres * plotHectares;
  const totalWaterLitres = roundWaterToTenths(totalWaterUnrounded);

  // Concentration of formulated product per litre of spray water in THIS plan
  const concMinPerLitre = doseMinPerHa / waterPerHaLitres;
  const concMaxPerLitre = doseMaxPerHa / waterPerHaLitres;

  // Case A: Total water needed for the plot is smaller than one full tank
  if (totalWaterUnrounded < tankLitres - 1e-9) {
    const lastTank: PartTankPlan = {
      waterLitres: totalWaterLitres,
      productMin: floorProductToTenths(totalWaterUnrounded * concMinPerLitre),
      productMax: floorProductToTenths(totalWaterUnrounded * concMaxPerLitre),
    };
    return {
      waterPerHaLitres,
      totalWaterLitres,
      tankSizeLitres: tankLitres,
      fullTanks: 0,
      perFullTankMin: 0,
      perFullTankMax: 0,
      lastTank: lastTank.waterLitres > 0 ? lastTank : null,
      isSpokenPlan,
    };
  }

  // Case B: One or more full tanks, plus an optional part-filled last tank
  const fullTanks = Math.floor(totalWaterUnrounded / tankLitres + 1e-9);
  const perFullTankMin = floorProductToTenths(tankLitres * concMinPerLitre);
  const perFullTankMax = floorProductToTenths(tankLitres * concMaxPerLitre);

  const remWaterUnrounded = Math.max(0, totalWaterUnrounded - fullTanks * tankLitres);
  const remWaterRounded = roundWaterToTenths(remWaterUnrounded);

  const lastTank: PartTankPlan | null =
    remWaterRounded > 0
      ? {
          waterLitres: remWaterRounded,
          productMin: floorProductToTenths(remWaterUnrounded * concMinPerLitre),
          productMax: floorProductToTenths(remWaterUnrounded * concMaxPerLitre),
        }
      : null;

  return {
    waterPerHaLitres,
    totalWaterLitres,
    tankSizeLitres: tankLitres,
    fullTanks,
    perFullTankMin,
    perFullTankMax,
    lastTank,
    isSpokenPlan,
  };
}

/**
 * Calculates total formulated product and separate sprayer-tank mixing plans
 * for a verified ApprovedUseRow. Throws on invalid non-positive plot or tank inputs.
 */
export function calculateDose(params: {
  row: ApprovedUseRow;
  plotAcres: number;
  tankLitres: number;
}): DoseCalculationResult {
  logFunctionCall('calculateDose', {
    crop: params.row.crop,
    pest: params.row.pest,
    plotAcres: params.plotAcres,
    tankLitres: params.tankLitres,
  });

  const { row, plotAcres, tankLitres } = params;
  if (
    !Number.isFinite(plotAcres) ||
    plotAcres <= 0 ||
    plotAcres > 10_000 ||
    !Number.isFinite(tankLitres) ||
    tankLitres <= 0 ||
    tankLitres > 5_000
  ) {
    throw new Error('Plot size and tank size must be positive numbers.');
  }

  const plotHectares = plotAcres / ACRES_PER_HECTARE;
  const totalProductMin = floorProductToTenths(row.doseMinPerHa * plotHectares);
  const totalProductMax = floorProductToTenths(row.doseMaxPerHa * plotHectares);

  const isGranuleWithoutWater =
    row.waterMinLPerHa === 0 && row.waterMaxLPerHa === 0;

  const mixingPlans: WaterMixingPlan[] = [];

  if (!isGranuleWithoutWater) {
    // Speak ONLY the plan with more water (waterMaxLPerHa); place it first.
    mixingPlans.push(
      buildSingleWaterPlan({
        waterPerHaLitres: row.waterMaxLPerHa,
        doseMinPerHa: row.doseMinPerHa,
        doseMaxPerHa: row.doseMaxPerHa,
        plotHectares,
        tankLitres,
        isSpokenPlan: true,
      }),
    );

    if (Math.abs(row.waterMaxLPerHa - row.waterMinLPerHa) > 1e-6) {
      mixingPlans.push(
        buildSingleWaterPlan({
          waterPerHaLitres: row.waterMinLPerHa,
          doseMinPerHa: row.doseMinPerHa,
          doseMaxPerHa: row.doseMaxPerHa,
          plotHectares,
          tankLitres,
          isSpokenPlan: false,
        }),
      );
    }
  }

  return {
    crop: row.crop,
    pest: row.pest,
    plotAcres,
    tankLitres,
    doseUnit: row.doseUnit,
    doseMinPerHa: row.doseMinPerHa,
    doseMaxPerHa: row.doseMaxPerHa,
    totalProductMin,
    totalProductMax,
    waitingDays: row.waitingDays,
    isGranuleWithoutWater,
    mixingPlans,
    source: row.source,
  };
}
