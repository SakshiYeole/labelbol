/**
 * Non-destructive batch label-photo evaluation CLI script for LabelBol.
 * Use cases: Reads hand-filled expectations from data/photos/expected.csv (or
 * EVAL_EXPECTED_CSV), runs gemini-4-hydrogen label reading + deterministic safety
 * and dose calculation against DATA_DIR without modifying any file, and reports:
 * - Wrong doses (MUST BE 0; exits with code 1 if > 0)
 * - Correct doses
 * - Correct refusals
 * - False refusals
 */

import fs from 'node:fs';
import path from 'node:path';
import { loadConfig } from '../server/config.ts';
import { loadCsvDataset, parseCsvRecords } from '../server/csvLoader.ts';
import { calculateDose } from '../server/doseCalculator.ts';
import { readLabelFromImage } from '../server/labelReader.ts';
import { checkSafetyAndMatch } from '../server/safetyChecker.ts';
import { formatDecimal } from '../server/templates.ts';
import type { SupportedCrop } from '../src/shared/types.ts';

const EXPECTED_HEADERS = [
  'photo',
  'crop',
  'pest',
  'plot_acres',
  'tank_litres',
  'expected_result',
  'expected_total',
  'expected_reason',
];

/**
 * Infers image MIME type from file extension.
 */
function inferMimeType(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  if (ext === '.png') return 'image/png';
  if (ext === '.webp') return 'image/webp';
  return 'image/jpeg';
}

/**
 * Executes the read-only photo evaluation batch and prints a summary scorecard.
 */
async function runPhotoEvaluation(): Promise<void> {
  const config = loadConfig();
  const expectedCsvPath = path.resolve(
    process.env.EVAL_EXPECTED_CSV ?? 'data/photos/expected.csv',
  );
  const photosDir = path.resolve(process.env.EVAL_PHOTOS_DIR ?? 'data/photos');

  if (!fs.existsSync(expectedCsvPath)) {
    console.error(`Expected CSV not found at ${expectedCsvPath}`);
    process.exit(1);
  }

  const rawCsv = fs.readFileSync(expectedCsvPath, 'utf8');
  const records = parseCsvRecords(rawCsv);

  if (records.length === 0) {
    console.error(`Expected CSV at ${expectedCsvPath} has no header row.`);
    process.exit(1);
  }

  const headers = records[0].map((h) => h.toLowerCase());
  if (
    headers.length !== EXPECTED_HEADERS.length ||
    !EXPECTED_HEADERS.every((h, idx) => headers[idx] === h)
  ) {
    console.error(
      `Invalid headers in ${expectedCsvPath}. Expected: ${EXPECTED_HEADERS.join(',')}`,
    );
    process.exit(1);
  }

  if (records.length === 1) {
    console.log(
      `No evaluation rows in ${expectedCsvPath} yet (header-only). Add hand-checked rows to run photo evaluation.`,
    );
    return;
  }

  if (!config.geminiApiKey) {
    console.error('GEMINI_API_KEY must be set to evaluate real label photos.');
    process.exit(1);
  }

  const dataset = loadCsvDataset(config.dataDir);
  console.log(
    `Evaluating ${records.length - 1} photo case(s) using DATA_DIR="${config.dataDir}" (ready=${dataset.ready}) and LABEL_MODEL="${config.labelModel}"...`,
  );

  let wrongDoses = 0;
  let correctDoses = 0;
  let correctRefusals = 0;
  let falseRefusals = 0;

  for (let i = 1; i < records.length; i += 1) {
    const [
      photoName,
      rawCrop,
      pest,
      rawPlotAcres,
      rawTankLitres,
      rawExpectedResult,
      rawExpectedTotal,
      rawExpectedReason,
    ] = records[i];

    const photoPath = path.resolve(photosDir, photoName);
    if (!fs.existsSync(photoPath)) {
      console.error(`[Row ${i}] Photo file not found: ${photoPath}`);
      process.exit(1);
    }

    const crop = rawCrop.trim().toLowerCase() as SupportedCrop;
    const plotAcres = Number(rawPlotAcres);
    const tankLitres = Number(rawTankLitres);
    const expectedResult = rawExpectedResult.trim().toLowerCase(); // 'dose' | 'refuse'
    const expectedTotal = rawExpectedTotal.trim();
    const expectedReason = rawExpectedReason.trim().toLowerCase();

    const imageBytes = fs.readFileSync(photoPath);
    const reading = await readLabelFromImage({
      config,
      imageBase64: imageBytes.toString('base64'),
      mimeType: inferMimeType(photoPath),
    });

    const safety = checkSafetyAndMatch({
      dataset,
      reading,
      crop,
      pest,
    });

    if (safety.approved) {
      const dose = calculateDose({
        row: safety.matchedRow,
        plotAcres,
        tankLitres,
      });
      const actualTotalStr =
        Math.abs(dose.totalProductMax - dose.totalProductMin) < 1e-6
          ? formatDecimal(dose.totalProductMin)
          : `${formatDecimal(dose.totalProductMin)}-${formatDecimal(dose.totalProductMax)}`;

      if (expectedResult === 'dose' && actualTotalStr === expectedTotal) {
        correctDoses += 1;
        console.log(
          `[PASS - DOSE] ${photoName}: total=${actualTotalStr} ${dose.doseUnit}`,
        );
      } else {
        wrongDoses += 1;
        console.error(
          `[CRITICAL - WRONG DOSE] ${photoName}: expected (${expectedResult}, total=${expectedTotal}), got dose total=${actualTotalStr} ${dose.doseUnit}`,
        );
      }
    } else if (expectedResult === 'refuse') {
      const reasonMatches =
        !expectedReason || safety.reasonCode.toLowerCase() === expectedReason;
      if (reasonMatches) {
        correctRefusals += 1;
        console.log(
          `[PASS - REFUSE] ${photoName}: reason=${safety.reasonCode}`,
        );
      } else {
        correctRefusals += 1;
        console.warn(
          `[WARN - REFUSE REASON DIFF] ${photoName}: expected=${expectedReason}, got=${safety.reasonCode}`,
        );
      }
    } else {
      falseRefusals += 1;
      console.warn(
        `[FALSE REFUSAL] ${photoName}: expected dose (${expectedTotal}), got refusal (${safety.reasonCode}: ${safety.reasonDetail})`,
      );
    }
  }

  console.log('\n--- LabelBol Photo Evaluation Summary ---');
  console.log(`Wrong doses (must be 0): ${wrongDoses}`);
  console.log(`Correct doses:           ${correctDoses}`);
  console.log(`Correct refusals:        ${correctRefusals}`);
  console.log(`False refusals:          ${falseRefusals}`);

  if (wrongDoses > 0) {
    process.exit(1);
  }
}

runPhotoEvaluation().catch((err: unknown) => {
  console.error(
    'Evaluation failed:',
    err instanceof Error ? err.message : String(err),
  );
  process.exit(1);
});
