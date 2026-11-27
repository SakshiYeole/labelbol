/**
 * Deterministic safety gate and approved-table matcher for LabelBol.
 * Use cases: Enforces the non-negotiable verification order:
 * 1. Official CSV files must both be valid and non-empty.
 * 2. Whole-word banned / refused / restricted ingredient check.
 * 3. Label must be a readable pesticide label AND every extracted ingredient name
 *    and numeric strength must literally appear in the printed composition_text.
 * 4. Exact match of ingredients, strengths, formulation, crop, and pest in approved_uses.csv.
 */

import type {
  LabelReading,
  RefusalReasonCode,
  SupportedCrop,
} from '../src/shared/types.ts';
import type { ApprovedUseRow, BannedRow, LoadedDataset } from './csvLoader.ts';
import { normalizeToken } from './csvLoader.ts';
import { logFunctionCall } from './logger.ts';

export type SafetyCheckOutcome =
  | {
      approved: true;
      matchedRow: ApprovedUseRow;
    }
  | {
      approved: false;
      reasonCode: RefusalReasonCode;
      reasonDetail: string;
      matchedBannedRow?: BannedRow;
    };

/**
 * Escapes regex metacharacters in a literal string.
 */
function escapeRegExp(str: string): string {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Checks whether bannedName appears as a whole word (or whole-word phrase)
 * inside candidateIngredientName, case-insensitively.
 * Example: "Phorate" does NOT match "Acephate", while "Paraquat Dichloride"
 * matches "Paraquat dichloride" and "Carbofuran" matches "Carbofuran 3%".
 */
export function containsWholeWordIngredient(
  candidateIngredientName: string,
  bannedName: string,
): boolean {
  const normCandidate = normalizeToken(candidateIngredientName);
  const normBanned = normalizeToken(bannedName);
  if (!normCandidate || !normBanned) {
    return false;
  }
  const pattern = new RegExp(
    `(?<![a-z0-9])${escapeRegExp(normBanned)}(?![a-z0-9])`,
    'i',
  );
  return pattern.test(normCandidate);
}

/**
 * Verifies that an ingredient's name and numeric strength percentage literally
 * appear in the printed composition_text read from the bottle.
 */
export function isIngredientPresentInCompositionText(
  compositionText: string,
  ingredientName: string,
  strengthPercent: number,
): boolean {
  const normComp = normalizeToken(compositionText);
  const normName = normalizeToken(ingredientName);
  if (!normComp || !normName || !Number.isFinite(strengthPercent) || strengthPercent <= 0) {
    return false;
  }

  // Require whole-word presence of the ingredient name inside composition_text
  if (!containsWholeWordIngredient(normComp, normName)) {
    return false;
  }

  // Extract all numeric values from composition_text and ensure at least one
  // equals strengthPercent (so 25 matches "25%", "25.00% w/w", "025%",
  // while never matching "2.5%" or "12.5%").
  const numericMatches = normComp.match(/\d+(?:\.\d+)?/g) ?? [];
  const hasMatchingNumber = numericMatches.some(
    (numStr) => Math.abs(Number(numStr) - strengthPercent) < 1e-6,
  );
  return hasMatchingNumber;
}

/**
 * Runs all deterministic safety checks in strict priority order and returns
 * either the single matching ApprovedUseRow or a specific refusal reason.
 */
export function checkSafetyAndMatch(params: {
  dataset: LoadedDataset;
  reading: LabelReading;
  crop: SupportedCrop;
  pest: string;
}): SafetyCheckOutcome {
  logFunctionCall('checkSafetyAndMatch', {
    crop: params.crop,
    pest: params.pest,
    isPesticideLabel: params.reading.is_pesticide_label,
    isReadable: params.reading.is_readable,
    ingredientCount: params.reading.active_ingredients?.length ?? 0,
    formulation: params.reading.formulation_code,
  });

  const { dataset, reading, crop, pest } = params;

  // 0. If either CSV file is missing, empty, or invalid, refuse everything.
  if (!dataset.ready) {
    return {
      approved: false,
      reasonCode: 'data_unavailable',
      reasonDetail:
        dataset.errorReason ?? 'Official pesticide data tables are not loaded.',
    };
  }

  // 1. Check banned, refused, or restricted ingredients FIRST (whole-word match).
  const extractedIngredients = Array.isArray(reading.active_ingredients)
    ? reading.active_ingredients
    : [];

  for (const extracted of extractedIngredients) {
    for (const bannedRow of dataset.bannedRows) {
      if (containsWholeWordIngredient(extracted.name, bannedRow.ingredient)) {
        return {
          approved: false,
          reasonCode: 'banned_ingredient',
          reasonDetail: `${bannedRow.ingredient} is listed as ${bannedRow.status}.`,
          matchedBannedRow: bannedRow,
        };
      }
    }
  }

  // 2. Check that the photo is a readable pesticide label and name + strength
  //    are literally present in composition_text.
  if (!reading.is_pesticide_label) {
    return {
      approved: false,
      reasonCode: 'not_pesticide_label',
      reasonDetail: 'The photo does not show a pesticide bottle label.',
    };
  }

  const normalizedFormulation = (reading.formulation_code ?? '').trim().toUpperCase();
  const compositionText = (reading.composition_text ?? '').trim();

  if (
    !reading.is_readable ||
    !compositionText ||
    extractedIngredients.length === 0 ||
    !normalizedFormulation
  ) {
    return {
      approved: false,
      reasonCode: 'label_unreadable',
      reasonDetail:
        'The composition, strength, or formulation code could not be clearly read from the label.',
    };
  }

  for (const item of extractedIngredients) {
    if (
      !item.name?.trim() ||
      typeof item.strength_percent !== 'number' ||
      !Number.isFinite(item.strength_percent) ||
      item.strength_percent <= 0 ||
      item.strength_percent > 100 ||
      !isIngredientPresentInCompositionText(
        compositionText,
        item.name,
        item.strength_percent,
      )
    ) {
      return {
        approved: false,
        reasonCode: 'composition_mismatch',
        reasonDetail:
          'Active ingredient name and percentage could not be verified inside the printed composition text.',
      };
    }
  }

  // 3. Exact match of ingredients, strengths, formulation, crop, and pest in approved_uses.csv.
  const normalizedPest = normalizeToken(pest);
  if (!normalizedPest || normalizedPest === 'other / not sure') {
    return {
      approved: false,
      reasonCode: 'pest_not_sure',
      reasonDetail: 'Pest was selected as other / not sure.',
    };
  }

  if (crop !== 'rice' && crop !== 'cotton') {
    return {
      approved: false,
      reasonCode: 'unapproved_use',
      reasonDetail: `Unsupported crop "${String(crop)}".`,
    };
  }

  const canonicalBottleIngredients = [...extractedIngredients]
    .map((item) => ({
      normalizedName: normalizeToken(item.name),
      strengthPercent: item.strength_percent,
    }))
    .sort((a, b) =>
      a.normalizedName === b.normalizedName
        ? a.strengthPercent - b.strengthPercent
        : a.normalizedName.localeCompare(b.normalizedName),
    );

  const matchingRows = dataset.approvedRows.filter((row) => {
    if (
      row.crop !== crop ||
      row.normalizedPest !== normalizedPest ||
      row.normalizedFormulation !== normalizedFormulation ||
      row.ingredients.length !== canonicalBottleIngredients.length
    ) {
      return false;
    }

    return row.ingredients.every((rowIng, idx) => {
      const bottleIng = canonicalBottleIngredients[idx];
      return (
        rowIng.normalizedName === bottleIng.normalizedName &&
        Math.abs(rowIng.strengthPercent - bottleIng.strengthPercent) < 1e-6
      );
    });
  });

  if (matchingRows.length !== 1) {
    return {
      approved: false,
      reasonCode: 'unapproved_use',
      reasonDetail:
        matchingRows.length === 0
          ? 'This formulation and strength is not in the approved list for the selected crop and pest.'
          : 'Multiple conflicting entries matched in approved_uses.csv.',
    };
  }

  return {
    approved: true,
    matchedRow: matchingRows[0],
  };
}
