/**
 * Automated verification suite for LabelBol Steps 2, 4, 5, and 7.
 * Use cases: Verifies CSV readiness refusal, whole-word banned matching, literal
 * composition_text verification, TNAU Buprofezin reference math, <1 tank and exact
 * full-tank edge cases, combination ranges, waterless granules, HMAC enforcement
 * on /api/calculate-dose and /api/speak, higher-water-only spoken templates, and
 * live Gemini Interactions API calls (when GEMINI_API_KEY is set).
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import test from 'node:test';
import { createApp } from '../server/app.ts';
import { loadConfig } from '../server/config.ts';
import { loadCsvDataset } from '../server/csvLoader.ts';
import { calculateDose } from '../server/doseCalculator.ts';
import { readLabelFromImage } from '../server/labelReader.ts';
import {
  checkSafetyAndMatch,
  containsWholeWordIngredient,
  isIngredientPresentInCompositionText,
} from '../server/safetyChecker.ts';
import { signPayload } from '../server/signer.ts';
import { synthesizeSignedSpeech } from '../server/ttsService.ts';
import type {
  ApprovedDoseResponse,
  CalculateDoseResponse,
  LabelReading,
  ReadLabelResponse,
  RefusedDoseResponse,
} from '../src/shared/types.ts';

const TEST_SECRET = '0123456789abcdef0123456789abcdef-strong-secret';

/**
 * Starts an Express app on an ephemeral local port for isolated HTTP assertions.
 */
async function startEphemeralServer(
  app: ReturnType<typeof createApp>,
): Promise<{ baseUrl: string; close: () => Promise<void> }> {
  return new Promise((resolve) => {
    const server = app.listen(0, '127.0.0.1', () => {
      const { port } = server.address() as AddressInfo;
      resolve({
        baseUrl: `http://127.0.0.1:${port}`,
        close: () =>
          new Promise<void>((done, reject) => {
            server.close((err) => (err ? reject(err) : done()));
          }),
      });
    });
  });
}

test('Header-only data/ CSVs report ready=false and refuse every dose calculation', () => {
  const prodDataset = loadCsvDataset('data');
  assert.equal(prodDataset.ready, false);

  const validReading: LabelReading = {
    is_pesticide_label: true,
    is_readable: true,
    composition_text: 'Buprofezin 25% SC',
    active_ingredients: [{ name: 'Buprofezin', strength_percent: 25 }],
    formulation_code: 'SC',
  };

  const outcome = checkSafetyAndMatch({
    dataset: prodDataset,
    reading: validReading,
    crop: 'rice',
    pest: 'Brown Planthopper',
  });

  assert.equal(outcome.approved, false);
  if (!outcome.approved) {
    assert.equal(outcome.reasonCode, 'data_unavailable');
  }
});

test('Whole-word banned matcher catches banned phrases and punctuation names without false substring hits', () => {
  // "Phorate" must NOT match "Acephate"
  assert.equal(containsWholeWordIngredient('Acephate', 'Phorate'), false);
  // "Phorate" MUST match "Phorate" and "Phorate 10G"
  assert.equal(containsWholeWordIngredient('Phorate', 'Phorate'), true);
  assert.equal(containsWholeWordIngredient('Phorate 10G', 'Phorate'), true);
  // Multi-word phrase match
  assert.equal(
    containsWholeWordIngredient('Paraquat dichloride', 'Paraquat Dichloride'),
    true,
  );
  // Punctuated chemical name ("2,4, 5-T")
  assert.equal(containsWholeWordIngredient('2,4, 5-T', '2,4, 5-T'), true);
  assert.equal(containsWholeWordIngredient('2,4-D Ethyl Ester', '2,4, 5-T'), false);

  const fixtureDataset = loadCsvDataset('tests/fixtures');
  assert.equal(fixtureDataset.ready, true);

  const paraquatOutcome = checkSafetyAndMatch({
    dataset: fixtureDataset,
    reading: {
      is_pesticide_label: true,
      is_readable: true,
      composition_text: 'Paraquat Dichloride 24% SL',
      active_ingredients: [{ name: 'Paraquat Dichloride', strength_percent: 24 }],
      formulation_code: 'SL',
    },
    crop: 'cotton',
    pest: 'Jassids',
  });

  assert.equal(paraquatOutcome.approved, false);
  if (!paraquatOutcome.approved) {
    assert.equal(paraquatOutcome.reasonCode, 'banned_ingredient');
  }
});

test('Literal composition_text check accepts 25 vs 25.00% w/w and rejects wrong strength or missing name', () => {
  assert.equal(
    isIngredientPresentInCompositionText(
      'Composition: Buprofezin a.i. 25.00% w/w, Other ingredients Q.S.',
      'Buprofezin',
      25,
    ),
    true,
  );
  assert.equal(
    isIngredientPresentInCompositionText('Buprofezin 2.5% SC', 'Buprofezin', 25),
    false,
  );
  assert.equal(
    isIngredientPresentInCompositionText('B-PRO 25% SC Insecticide', 'Buprofezin', 25),
    false,
  );
});

test('TNAU Buprofezin 25% SC 1 acre / 15L tank matches exact floored mixing plan numbers', () => {
  const dataset = loadCsvDataset('tests/fixtures');
  const safety = checkSafetyAndMatch({
    dataset,
    reading: {
      is_pesticide_label: true,
      is_readable: true,
      composition_text: 'Buprofezin 25% SC',
      active_ingredients: [{ name: 'Buprofezin', strength_percent: 25 }],
      formulation_code: 'SC',
    },
    crop: 'rice',
    pest: 'Brown Planthopper',
  });

  assert.equal(safety.approved, true);
  if (!safety.approved) return;

  const dose = calculateDose({
    row: safety.matchedRow,
    plotAcres: 1,
    tankLitres: 15,
  });

  // 800 ml/ha / 2.47105 = 323.749... -> floored to 323.7 ml (NEVER 323.8)
  assert.equal(dose.totalProductMin, 323.7);
  assert.equal(dose.totalProductMax, 323.7);
  assert.equal(dose.waitingDays, 20);
  assert.equal(dose.mixingPlans.length, 2);

  // Plan 1: Higher water rate (500 L/ha) -> spoken plan
  const highPlan = dose.mixingPlans[0];
  assert.equal(highPlan.isSpokenPlan, true);
  assert.equal(highPlan.waterPerHaLitres, 500);
  assert.equal(highPlan.totalWaterLitres, 202.3);
  assert.equal(highPlan.fullTanks, 13);
  assert.equal(highPlan.perFullTankMin, 24);
  assert.equal(highPlan.perFullTankMax, 24);
  assert.notEqual(highPlan.lastTank, null);
  assert.equal(highPlan.lastTank?.waterLitres, 7.3);
  assert.equal(highPlan.lastTank?.productMin, 11.7);

  // Plan 2: Lower water rate (400 L/ha) -> shown separately, NOT spoken
  const lowPlan = dose.mixingPlans[1];
  assert.equal(lowPlan.isSpokenPlan, false);
  assert.equal(lowPlan.waterPerHaLitres, 400);
  assert.equal(lowPlan.totalWaterLitres, 161.9);
  assert.equal(lowPlan.fullTanks, 10);
  assert.equal(lowPlan.perFullTankMin, 30);
  assert.notEqual(lowPlan.lastTank, null);
  assert.equal(lowPlan.lastTank?.waterLitres, 11.9);
  assert.equal(lowPlan.lastTank?.productMin, 23.7);
});

test('Dose calculator handles plot water < 1 tank, exact full-tank division, combination ranges, and granules', () => {
  const dataset = loadCsvDataset('tests/fixtures');

  // 1. Plot water smaller than 1 tank: 0.05 acre on 500 L/ha with 15L tank -> ~10.1L (< 15L)
  const buproRow = dataset.approvedRows.find(
    (r) => r.rawIngredients === 'Buprofezin 25%',
  );
  assert.ok(buproRow);
  const subTankDose = calculateDose({
    row: buproRow,
    plotAcres: 0.05,
    tankLitres: 15,
  });
  const subTankPlan = subTankDose.mixingPlans[0];
  assert.equal(subTankPlan.fullTanks, 0);
  assert.equal(subTankPlan.totalWaterLitres, 10.1);
  assert.notEqual(subTankPlan.lastTank, null);
  assert.equal(subTankPlan.lastTank?.waterLitres, 10.1);
  // 800 * (0.05 / 2.47105) = 16.187... -> 16.1 ml
  assert.equal(subTankPlan.lastTank?.productMin, 16.1);

  // 2. Water divides evenly into full tanks (no part tank): 1 hectare (2.47105 acres) at 450 L/ha in 15L tanks = 30 full tanks, 0 remainder
  const exactRow = dataset.approvedRows.find(
    (r) => r.rawIngredients === 'Imidacloprid 17.8%',
  );
  assert.ok(exactRow);
  const exactTankDose = calculateDose({
    row: exactRow,
    plotAcres: 2.47105,
    tankLitres: 15,
  });
  assert.equal(exactTankDose.mixingPlans.length, 1);
  assert.equal(exactTankDose.mixingPlans[0].totalWaterLitres, 450);
  assert.equal(exactTankDose.mixingPlans[0].fullTanks, 30);
  assert.equal(exactTankDose.mixingPlans[0].lastTank, null);

  // 3. Combination product in reverse ingredient order + dose range
  const comboSafety = checkSafetyAndMatch({
    dataset,
    reading: {
      is_pesticide_label: true,
      is_readable: true,
      composition_text: 'Imidacloprid 1.8% + Acephate 50% SP',
      active_ingredients: [
        { name: 'Imidacloprid', strength_percent: 1.8 },
        { name: 'Acephate', strength_percent: 50 },
      ],
      formulation_code: 'SP',
    },
    crop: 'cotton',
    pest: 'Jassids',
  });
  assert.equal(comboSafety.approved, true);
  if (comboSafety.approved) {
    const comboDose = calculateDose({
      row: comboSafety.matchedRow,
      plotAcres: 1,
      tankLitres: 15,
    });
    assert.ok(comboDose.totalProductMax > comboDose.totalProductMin);
  }

  // 4. Granule without water (0 L/ha) -> total only, no mixing plans
  const granuleRow = dataset.approvedRows.find(
    (r) => r.rawIngredients === 'Cartap Hydrochloride 4%',
  );
  assert.ok(granuleRow);
  const granuleDose = calculateDose({
    row: granuleRow,
    plotAcres: 1,
    tankLitres: 15,
  });
  assert.equal(granuleDose.isGranuleWithoutWater, true);
  assert.equal(granuleDose.mixingPlans.length, 0);
  // 18750 / 2.47105 = 7587.867... -> floored to 7587.8 g
  assert.equal(granuleDose.totalProductMin, 7587.8);
});

test('API endpoints enforce HMAC signatures on /api/calculate-dose and /api/speak and speak only higher-water plan', async () => {
  let fakeNow = 2_000_000_000;
  const cfg = loadConfig({
    DATA_DIR: 'tests/fixtures',
    HMAC_SECRET: TEST_SECRET,
    HMAC_TTL_MS: '60000',
  });

  const fakeWav = Buffer.from('RIFF\x24\x00\x00\x00WAVEfmt ', 'binary');

  const app = createApp(cfg, {
    nowFn: () => fakeNow,
    labelReaderFn: async () => ({
      is_pesticide_label: true,
      is_readable: true,
      composition_text: 'Buprofezin 25% SC',
      active_ingredients: [{ name: 'Buprofezin', strength_percent: 25 }],
      formulation_code: 'SC',
    }),
    ttsSynthesizerFn: async ({ signedSpeech }) => {
      assert.ok(signedSpeech.payload.text.length > 0);
      return fakeWav;
    },
  });

  const srv = await startEphemeralServer(app);
  try {
    // 1. Metadata returns pests from tests/fixtures + "other / not sure"
    const metaRes = await fetch(`${srv.baseUrl}/api/metadata`);
    assert.equal(metaRes.status, 200);
    const meta = await metaRes.json();
    assert.equal(meta.isTestData, true);
    assert.equal(meta.dataReady, true);
    assert.ok(meta.pestsByCrop.rice.includes('brown planthopper'));
    assert.equal(meta.pestsByCrop.rice.at(-1), 'other / not sure');

    // 2. Read label returns HMAC-signed reading
    const tinyPngBase64 =
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVQIHWP4////fwAJ+wP9KobjigAAAABJRU5ErkJggg==';
    const readRes = await fetch(`${srv.baseUrl}/api/read-label`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: tinyPngBase64,
        mimeType: 'image/png',
      }),
    });
    assert.equal(readRes.status, 200);
    const { signedReading } = (await readRes.json()) as ReadLabelResponse;

    // 3. Reject tampered label reading (farmer or attacker edits strength 25 -> 10)
    const tamperedCalcRes = await fetch(`${srv.baseUrl}/api/calculate-dose`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        signedReading: {
          ...signedReading,
          payload: {
            ...signedReading.payload,
            active_ingredients: [{ name: 'Buprofezin', strength_percent: 10 }],
          },
        },
        crop: 'rice',
        pest: 'Brown Planthopper',
        plotAcres: 1,
        tankLitres: 15,
        language: 'kn',
      }),
    });
    assert.equal(tamperedCalcRes.status, 403);

    // 4. Valid signed reading succeeds and returns signed Kannada text mentioning ONLY 202.3L (higher water)
    const validCalcRes = await fetch(`${srv.baseUrl}/api/calculate-dose`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        signedReading,
        crop: 'rice',
        pest: 'Brown Planthopper',
        plotAcres: 1,
        tankLitres: 15,
        language: 'kn',
      }),
    });
    assert.equal(validCalcRes.status, 200);
    const calcBody = (await validCalcRes.json()) as CalculateDoseResponse;
    assert.equal(calcBody.outcome, 'approved');
    const approvedBody = calcBody as ApprovedDoseResponse;
    assert.equal(approvedBody.signedSpeech.payload.needsNativeSpeakerReview, true);
    assert.ok(approvedBody.signedSpeech.payload.text.includes('202.3'));
    assert.equal(approvedBody.signedSpeech.payload.text.includes('161.9'), false);

    // 5. /api/speak rejects arbitrary tampered text (403)
    const tamperedSpeakRes = await fetch(`${srv.baseUrl}/api/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        signedSpeech: {
          ...approvedBody.signedSpeech,
          payload: {
            ...approvedBody.signedSpeech.payload,
            text: 'Mix 999 ml in 1 litre of water',
          },
        },
      }),
    });
    assert.equal(tamperedSpeakRes.status, 403);

    // 6. /api/speak accepts valid server-signed speech and returns audio/wav
    const validSpeakRes = await fetch(`${srv.baseUrl}/api/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ signedSpeech: approvedBody.signedSpeech }),
    });
    assert.equal(validSpeakRes.status, 200);
    assert.ok(validSpeakRes.headers.get('content-type')?.includes('audio/wav'));

    // 7. Advance clock past TTL -> both /api/calculate-dose and /api/speak reject expired signatures (403)
    fakeNow += 61_000;
    const expiredCalcRes = await fetch(`${srv.baseUrl}/api/calculate-dose`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        signedReading,
        crop: 'rice',
        pest: 'Brown Planthopper',
        plotAcres: 1,
        tankLitres: 15,
        language: 'hi',
      }),
    });
    assert.equal(expiredCalcRes.status, 403);

    const expiredSpeakRes = await fetch(`${srv.baseUrl}/api/speak`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ signedSpeech: approvedBody.signedSpeech }),
    });
    assert.equal(expiredSpeakRes.status, 403);

    // 8. Reset clock and verify "other / not sure" pest produces clean refusal with "ask your agriculture officer"
    fakeNow = 2_000_000_000;
    const unsureCalcRes = await fetch(`${srv.baseUrl}/api/calculate-dose`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        signedReading,
        crop: 'rice',
        pest: 'other / not sure',
        plotAcres: 1,
        tankLitres: 15,
        language: 'hi',
      }),
    });
    assert.equal(unsureCalcRes.status, 200);
    const unsureBody = (await unsureCalcRes.json()) as RefusedDoseResponse;
    assert.equal(unsureBody.outcome, 'refused');
    assert.equal(unsureBody.reasonCode, 'pest_not_sure');
    assert.ok(unsureBody.reasonDetail.toLowerCase().includes('ask your agriculture officer'));
  } finally {
    await srv.close();
  }
});

test(
  'Live Gemini Interactions API smoke check on sample bottle photos and Kannada TTS (runs when GEMINI_API_KEY is set)',
  { skip: !process.env.GEMINI_API_KEY },
  async () => {
    const cfg = loadConfig({
      DATA_DIR: 'tests/fixtures',
      HMAC_SECRET: TEST_SECRET,
      GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    });
    const dataset = loadCsvDataset('tests/fixtures');

    const buproPhotoPath = path.resolve(
      'public/assets/aistudio/buprofezin-25sc-bpro_2f06ea7a.jpg',
    );
    const paraquatPhotoPath = path.resolve(
      'public/assets/aistudio/paraquat-24sl-sumax_547402db.jpg',
    );

    if (fs.existsSync(buproPhotoPath)) {
      const buproBytes = fs.readFileSync(buproPhotoPath);
      const buproReading = await readLabelFromImage({
        config: cfg,
        imageBase64: buproBytes.toString('base64'),
        mimeType: 'image/jpeg',
      });
      assert.equal(buproReading.is_pesticide_label, true);
      assert.equal(buproReading.is_readable, true);
      assert.equal(buproReading.formulation_code, 'SC');

      const buproSafety = checkSafetyAndMatch({
        dataset,
        reading: buproReading,
        crop: 'rice',
        pest: 'Brown Planthopper',
      });
      assert.equal(buproSafety.approved, true);
    }

    if (fs.existsSync(paraquatPhotoPath)) {
      const paraquatBytes = fs.readFileSync(paraquatPhotoPath);
      const paraquatReading = await readLabelFromImage({
        config: cfg,
        imageBase64: paraquatBytes.toString('base64'),
        mimeType: 'image/jpeg',
      });
      assert.equal(paraquatReading.is_pesticide_label, true);

      const paraquatSafety = checkSafetyAndMatch({
        dataset,
        reading: paraquatReading,
        crop: 'rice',
        pest: 'Brown Planthopper',
      });
      assert.equal(paraquatSafety.approved, false);
      if (!paraquatSafety.approved) {
        assert.equal(paraquatSafety.reasonCode, 'banned_ingredient');
      }
    }

    // Verify live Kannada WAV synthesis via gemini-3.8-flash-tts (store=false)
    const signedKn = signPayload({
      domain: 'speech-text',
      payload: {
        text: 'ಯಾವುದೇ ಪ್ರಮಾಣವನ್ನು ನೀಡಲಾಗುವುದಿಲ್ಲ. ದಯವಿಟ್ಟು ನಿಮ್ಮ ಕೃಷಿ ಅಧಿಕಾರಿಯನ್ನು ಕೇಳಿ.',
        language: 'kn' as const,
        needsNativeSpeakerReview: true as const,
      },
      secret: TEST_SECRET,
      ttlMs: 60_000,
    });

    const wavBuffer = await synthesizeSignedSpeech({
      config: cfg,
      signedSpeech: signedKn,
    });
    assert.ok(wavBuffer.byteLength > 44);
    assert.equal(wavBuffer.subarray(0, 4).toString('ascii'), 'RIFF');
    assert.equal(wavBuffer.subarray(8, 12).toString('ascii'), 'WAVE');
  },
);
