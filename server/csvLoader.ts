/**
 * Strict CSV loader and validator for approved_uses.csv and banned.csv.
 * Use cases: Reads official CIB&RC CSV files from DATA_DIR, parses quoted fields
 * safely, validates headers and numeric columns, and marks the dataset not-ready
 * if either file is missing, empty (0 rows), or invalid so the app refuses all doses.
 */

import fs from 'node:fs';
import path from 'node:path';
import type { DoseUnit, SupportedCrop } from '../src/shared/types.ts';
import { logFunctionCall, logWarn } from './logger.ts';

export interface ParsedIngredientSpec {
  name: string;
  normalizedName: string;
  strengthPercent: number;
}

export interface ApprovedUseRow {
  rawIngredients: string;
  ingredients: ParsedIngredientSpec[];
  formulation: string;
  normalizedFormulation: string;
  crop: SupportedCrop;
  pest: string;
  normalizedPest: string;
  doseMinPerHa: number;
  doseMaxPerHa: number;
  doseUnit: DoseUnit;
  waterMinLPerHa: number;
  waterMaxLPerHa: number;
  waitingDays: number;
  source: string;
}

export interface BannedRow {
  ingredient: string;
  normalizedIngredient: string;
  status: string;
  note: string;
  source: string;
}

export interface LoadedDataset {
  ready: boolean;
  errorReason?: string;
  approvedRows: ApprovedUseRow[];
  bannedRows: BannedRow[];
}

const APPROVED_HEADERS = [
  'ingredients',
  'formulation',
  'crop',
  'pest',
  'dose_min_per_ha',
  'dose_max_per_ha',
  'dose_unit',
  'water_min_l_per_ha',
  'water_max_l_per_ha',
  'waiting_days',
  'source',
];

const BANNED_HEADERS = ['ingredient', 'status', 'note', 'source'];

/**
 * Normalizes whitespace and case for deterministic string comparisons.
 */
export function normalizeToken(raw: string): string {
  return raw.trim().replace(/\s+/g, ' ').toLowerCase();
}

/**
 * Parses RFC-4180 CSV content into an array of row string arrays.
 * Supports quoted cells containing commas and escaped double quotes.
 */
export function parseCsvRecords(csvText: string): string[][] {
  const rows: string[][] = [];
  let currentRow: string[] = [];
  let currentCell = '';
  let inQuotes = false;

  const normalized = csvText.replace(/^\uFEFF/, '');

  for (let i = 0; i < normalized.length; i += 1) {
    const ch = normalized[i];

    if (inQuotes) {
      if (ch === '"') {
        if (normalized[i + 1] === '"') {
          currentCell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        currentCell += ch;
      }
      continue;
    }

    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ',') {
      currentRow.push(currentCell.trim());
      currentCell = '';
    } else if (ch === '\r') {
      if (normalized[i + 1] === '\n') {
        i += 1;
      }
      currentRow.push(currentCell.trim());
      currentCell = '';
      if (currentRow.some((c) => c.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
    } else if (ch === '\n') {
      currentRow.push(currentCell.trim());
      currentCell = '';
      if (currentRow.some((c) => c.length > 0)) {
        rows.push(currentRow);
      }
      currentRow = [];
    } else {
      currentCell += ch;
    }
  }

  if (inQuotes) {
    throw new Error('Unclosed quote in CSV file.');
  }

  if (currentCell.length > 0 || currentRow.length > 0) {
    currentRow.push(currentCell.trim());
    if (currentRow.some((c) => c.length > 0)) {
      rows.push(currentRow);
    }
  }

  return rows;
}

/**
 * Parses a plus-separated ingredients cell (e.g. "Acephate 50% + Imidacloprid 1.8%")
 * into canonical sorted ingredient specifications.
 */
export function parseIngredientsCell(cell: string): ParsedIngredientSpec[] {
  const parts = cell
    .split('+')
    .map((p) => p.trim())
    .filter((p) => p.length > 0);

  if (parts.length === 0) {
    throw new Error('Empty ingredients specification.');
  }

  const parsed: ParsedIngredientSpec[] = parts.map((part) => {
    const match = part.match(/^(.+?)\s+(\d+(?:\.\d+)?)\s*%$/);
    if (!match) {
      throw new Error(`Invalid ingredient format "${part}" (expected "<Name> <Percent>%").`);
    }
    const name = match[1].trim();
    const strengthPercent = Number(match[2]);
    if (!name || !Number.isFinite(strengthPercent) || strengthPercent <= 0 || strengthPercent > 100) {
      throw new Error(`Invalid ingredient strength in "${part}".`);
    }
    return {
      name,
      normalizedName: normalizeToken(name),
      strengthPercent,
    };
  });

  return parsed.sort((a, b) =>
    a.normalizedName === b.normalizedName
      ? a.strengthPercent - b.strengthPercent
      : a.normalizedName.localeCompare(b.normalizedName),
  );
}

/**
 * Loads and validates approved_uses.csv and banned.csv from dataDir.
 * Returns ready=false if either file is missing, empty, or contains invalid data.
 */
export function loadCsvDataset(dataDir: string): LoadedDataset {
  logFunctionCall('loadCsvDataset', { dataDir });

  const resolvedBase = path.resolve(dataDir);
  const approvedPath = path.join(resolvedBase, 'approved_uses.csv');
  const bannedPath = path.join(resolvedBase, 'banned.csv');

  if (!fs.existsSync(approvedPath) || !fs.existsSync(bannedPath)) {
    logWarn('One or both CSV data files are missing', { dataDir });
    return {
      ready: false,
      errorReason: 'Official data files are missing.',
      approvedRows: [],
      bannedRows: [],
    };
  }

  try {
    const approvedRaw = fs.readFileSync(approvedPath, 'utf8');
    const bannedRaw = fs.readFileSync(bannedPath, 'utf8');

    const approvedRecords = parseCsvRecords(approvedRaw);
    const bannedRecords = parseCsvRecords(bannedRaw);

    if (approvedRecords.length === 0 || bannedRecords.length === 0) {
      return {
        ready: false,
        errorReason: 'One or both CSV files have no header row.',
        approvedRows: [],
        bannedRows: [],
      };
    }

    const approvedHeader = approvedRecords[0].map((h) => h.toLowerCase());
    if (
      approvedHeader.length !== APPROVED_HEADERS.length ||
      !APPROVED_HEADERS.every((h, idx) => approvedHeader[idx] === h)
    ) {
      return {
        ready: false,
        errorReason: 'Invalid column headers in approved_uses.csv.',
        approvedRows: [],
        bannedRows: [],
      };
    }

    const bannedHeader = bannedRecords[0].map((h) => h.toLowerCase());
    if (
      bannedHeader.length !== BANNED_HEADERS.length ||
      !BANNED_HEADERS.every((h, idx) => bannedHeader[idx] === h)
    ) {
      return {
        ready: false,
        errorReason: 'Invalid column headers in banned.csv.',
        approvedRows: [],
        bannedRows: [],
      };
    }

    const bannedRows: BannedRow[] = [];
    for (let i = 1; i < bannedRecords.length; i += 1) {
      const row = bannedRecords[i];
      if (row.length !== BANNED_HEADERS.length) {
        throw new Error(`banned.csv line ${i + 1}: expected ${BANNED_HEADERS.length} columns.`);
      }
      const [ingredient, status, note, source] = row;
      if (!ingredient || !status || !source) {
        throw new Error(`banned.csv line ${i + 1}: missing required field.`);
      }
      bannedRows.push({
        ingredient,
        normalizedIngredient: normalizeToken(ingredient),
        status: normalizeToken(status),
        note,
        source,
      });
    }

    const approvedRows: ApprovedUseRow[] = [];
    for (let i = 1; i < approvedRecords.length; i += 1) {
      const row = approvedRecords[i];
      if (row.length !== APPROVED_HEADERS.length) {
        throw new Error(
          `approved_uses.csv line ${i + 1}: expected ${APPROVED_HEADERS.length} columns.`,
        );
      }
      const [
        rawIngredients,
        formulation,
        rawCrop,
        pest,
        rawDoseMin,
        rawDoseMax,
        rawDoseUnit,
        rawWaterMin,
        rawWaterMax,
        rawWaitingDays,
        source,
      ] = row;

      const crop = normalizeToken(rawCrop);
      if (crop !== 'rice' && crop !== 'cotton') {
        throw new Error(`approved_uses.csv line ${i + 1}: unsupported crop "${rawCrop}".`);
      }

      const doseUnit = normalizeToken(rawDoseUnit);
      if (doseUnit !== 'ml' && doseUnit !== 'g') {
        throw new Error(`approved_uses.csv line ${i + 1}: invalid dose_unit "${rawDoseUnit}".`);
      }

      const ingredients = parseIngredientsCell(rawIngredients);
      const normalizedFormulation = formulation.trim().toUpperCase();
      const normalizedPest = normalizeToken(pest);
      const doseMinPerHa = Number(rawDoseMin);
      const doseMaxPerHa = Number(rawDoseMax);
      const waterMinLPerHa = Number(rawWaterMin);
      const waterMaxLPerHa = Number(rawWaterMax);
      const waitingDays = Number(rawWaitingDays);

      if (
        !normalizedFormulation ||
        !normalizedPest ||
        !source ||
        !Number.isFinite(doseMinPerHa) ||
        !Number.isFinite(doseMaxPerHa) ||
        doseMinPerHa <= 0 ||
        doseMaxPerHa < doseMinPerHa ||
        !Number.isFinite(waterMinLPerHa) ||
        !Number.isFinite(waterMaxLPerHa) ||
        waterMinLPerHa < 0 ||
        waterMaxLPerHa < waterMinLPerHa ||
        (waterMinLPerHa === 0 && waterMaxLPerHa > 0) ||
        !Number.isFinite(waitingDays) ||
        waitingDays < 0
      ) {
        throw new Error(`approved_uses.csv line ${i + 1}: invalid numeric or text values.`);
      }

      approvedRows.push({
        rawIngredients,
        ingredients,
        formulation: formulation.trim(),
        normalizedFormulation,
        crop,
        pest: pest.trim(),
        normalizedPest,
        doseMinPerHa,
        doseMaxPerHa,
        doseUnit,
        waterMinLPerHa,
        waterMaxLPerHa,
        waitingDays,
        source,
      });
    }

    if (approvedRows.length === 0 || bannedRows.length === 0) {
      return {
        ready: false,
        errorReason:
          approvedRows.length === 0 && bannedRows.length === 0
            ? 'Both approved_uses.csv and banned.csv are empty.'
            : approvedRows.length === 0
              ? 'approved_uses.csv has no approved rows yet.'
              : 'banned.csv has no rows yet.',
        approvedRows,
        bannedRows,
      };
    }

    return {
      ready: true,
      approvedRows,
      bannedRows,
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logWarn('CSV validation failed', { dataDir, message });
    return {
      ready: false,
      errorReason: `Invalid official data file: ${message}`,
      approvedRows: [],
      bannedRows: [],
    };
  }
}

/**
 * Extracts sorted pest names per crop from loaded approved rows, always ending
 * with "other / not sure".
 */
export function listPestsByCrop(
  approvedRows: ApprovedUseRow[],
): Record<SupportedCrop, string[]> {
  const riceSet = new Set<string>();
  const cottonSet = new Set<string>();

  for (const row of approvedRows) {
    if (row.crop === 'rice') {
      riceSet.add(row.pest);
    } else if (row.crop === 'cotton') {
      cottonSet.add(row.pest);
    }
  }

  const sortAlpha = (a: string, b: string) => a.localeCompare(b);
  return {
    rice: [...Array.from(riceSet).sort(sortAlpha), 'other / not sure'],
    cotton: [...Array.from(cottonSet).sort(sortAlpha), 'other / not sure'],
  };
}
