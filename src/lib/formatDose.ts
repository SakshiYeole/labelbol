/**
 * Display formatting for dose amounts.
 */

import type { DoseUnit } from '../types.ts';

/**
 * Formats a rounded number without a trailing ".0".
 */
export function formatNum(value: number): string {
  const fixed = value.toFixed(1);
  return fixed.endsWith('.0') ? fixed.slice(0, -2) : fixed;
}

/**
 * Formats a single product dose or min–max range with its English unit (ml or g).
 */
export function formatRange(minVal: number, maxVal: number, unit: DoseUnit): string {
  if (Math.abs(maxVal - minVal) < 1e-6) {
    return `${formatNum(minVal)} ${unit}`;
  }
  return `${formatNum(minVal)} – ${formatNum(maxVal)} ${unit}`;
}
