/**
 * Express application factory for LabelBol.
 * Use cases: Wires Cloud Run proxy trust, path-confinement guards blocking
 * /data and /assets/aistudio exposure, upload size limits, per-IP and hourly
 * instance rate limits, mandatory production HMAC_SECRET checks, and the core
 * endpoints (/api/health, /api/metadata, /api/read-label, /api/calculate-dose, /api/speak).
 */

import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';
import type {
  CalculateDoseRequest,
  CalculateDoseResponse,
  HealthResponse,
  LabelReading,
  MetadataResponse,
  ReadLabelRequest,
  ReadLabelResponse,
  SignedEnvelope,
  SpeakRequest,
  SpeechPayload,
  SupportedCrop,
  SupportedLanguage,
} from '../src/shared/types.ts';
import type { AppConfig } from './config.ts';
import { listPestsByCrop, loadCsvDataset } from './csvLoader.ts';
import { calculateDose } from './doseCalculator.ts';
import { readLabelFromImage } from './labelReader.ts';
import { logError, logFunctionCall, logWarn } from './logger.ts';
import { createRateLimiter } from './rateLimiter.ts';
import { checkSafetyAndMatch } from './safetyChecker.ts';
import { isHmacSecretValid, signPayload, verifySignedPayload } from './signer.ts';
import {
  buildApprovedSpeechPayload,
  buildRefusalSpeechPayload,
} from './templates.ts';
import { SpeechSignatureError, synthesizeSignedSpeech } from './ttsService.ts';

const ALLOWED_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export interface CreateAppOptions {
  nowFn?: () => number;
  labelReaderFn?: (params: {
    config: AppConfig;
    imageBase64: string;
    mimeType: string;
  }) => Promise<LabelReading>;
  ttsSynthesizerFn?: (params: {
    config: AppConfig;
    signedSpeech: SignedEnvelope<SpeechPayload>;
    nowMs?: number;
  }) => Promise<Buffer>;
}

/**
 * Strips an optional data URL prefix ("data:image/jpeg;base64,...") from a base64 string.
 */
function stripDataUrlPrefix(raw: string): string {
  const commaIdx = raw.indexOf(',');
  if (raw.startsWith('data:') && commaIdx !== -1) {
    return raw.slice(commaIdx + 1).trim();
  }
  return raw.trim();
}

/**
 * Checks whether a value is a supported language ('kn' | 'hi').
 */
function isSupportedLanguage(val: unknown): val is SupportedLanguage {
  return val === 'kn' || val === 'hi';
}

/**
 * Checks whether a value is a supported crop ('rice' | 'cotton').
 */
function isSupportedCrop(val: unknown): val is SupportedCrop {
  return val === 'rice' || val === 'cotton';
}

/**
 * Builds and returns a configured Express application without binding a network port,
 * allowing deterministic automated testing as well as Cloud Run hosting.
 */
export function createApp(
  config: AppConfig,
  options: CreateAppOptions = {},
): Express {
  const app = express();
  const nowFn = options.nowFn ?? (() => Date.now());
  const runLabelReader = options.labelReaderFn ?? readLabelFromImage;
  const runTtsSynthesizer = options.ttsSynthesizerFn ?? synthesizeSignedSpeech;

  // Behind Cloud Run's Google Front End load balancer (1 proxy hop), trust hop 1
  // so req.ip reflects the real client IP rather than spoofed X-Forwarded-For prefixes.
  app.set('trust proxy', 1);
  app.disable('x-powered-by');

  // Hard block any attempt to request raw data files, test photos, or chat attachments
  app.use((req: Request, res: Response, next: NextFunction) => {
    const normalizedPath = req.path.toLowerCase();
    if (
      normalizedPath === '/data' ||
      normalizedPath.startsWith('/data/') ||
      normalizedPath === '/public' ||
      normalizedPath.startsWith('/public/') ||
      normalizedPath.startsWith('/assets/aistudio/')
    ) {
      logWarn('Blocked restricted static path access', { path: req.path });
      res.status(404).json({ error: 'Not found' });
      return;
    }
    next();
  });

  // Base64 encoding adds ~33% overhead; allow JSON body up to ceil(maxUploadBytes * 1.45) + 8KB
  // while enforcing exact decoded binary image byte length <= config.maxUploadBytes inside /api/read-label.
  const jsonBodyLimitBytes = Math.ceil(config.maxUploadBytes * 1.45) + 8192;
  app.use(express.json({ limit: jsonBodyLimitBytes }));

  // Lightweight Cloud Run health check (exempt from hourly instance request quota)
  app.get('/api/health', (_req: Request, res: Response) => {
    const body: HealthResponse = {
      ok: true,
      isProduction: config.isProduction,
      isTestData: config.isTestData,
      hmacConfigured: isHmacSecretValid(config.hmacSecret),
      geminiKeyConfigured: Boolean(config.geminiApiKey),
    };
    res.status(200).json(body);
  });

  const rateLimiter = createRateLimiter({
    perIpMaxRpm: config.perIpMaxRpm,
    instanceMaxRequestsPerHour: config.instanceMaxRequestsPerHour,
    nowFn,
  });

  // Apply per-IP and hourly instance rate caps to all functional /api/* endpoints
  app.use('/api', rateLimiter.middleware);

  // Enforce mandatory HMAC_SECRET in production before serving any functional API route
  app.use('/api', (_req: Request, res: Response, next: NextFunction) => {
    if (config.isProduction && !isHmacSecretValid(config.hmacSecret)) {
      logError('Refusing API request because HMAC_SECRET is missing in production');
      res.status(503).json({
        error: 'Server configuration incomplete: HMAC_SECRET must be set in production.',
      });
      return;
    }
    next();
  });

  // GET /api/metadata -> crops, dynamic pestsByCrop (+ "other / not sure"), dataReady, isTestData
  app.get('/api/metadata', (_req: Request, res: Response) => {
    logFunctionCall('GET /api/metadata', {
      dataDir: config.dataDir,
      isTestData: config.isTestData,
    });
    const dataset = loadCsvDataset(config.dataDir);
    const body: MetadataResponse = {
      isTestData: config.isTestData,
      dataReady: dataset.ready,
      crops: ['rice', 'cotton'],
      pestsByCrop: listPestsByCrop(dataset.approvedRows),
    };
    res.status(200).json(body);
  });

  // POST /api/read-label -> reads printed label via gemini-4-hydrogen and returns HMAC-signed reading
  app.post('/api/read-label', async (req: Request, res: Response) => {
    logFunctionCall('POST /api/read-label', {
      mimeType: (req.body as Partial<ReadLabelRequest> | undefined)?.mimeType,
    });

    const body = req.body as Partial<ReadLabelRequest> | undefined;
    const mimeType = typeof body?.mimeType === 'string' ? body.mimeType.trim().toLowerCase() : '';
    const rawBase64 = typeof body?.imageBase64 === 'string' ? stripDataUrlPrefix(body.imageBase64) : '';

    if (!ALLOWED_IMAGE_MIME_TYPES.has(mimeType)) {
      res.status(400).json({
        error: 'Unsupported image format. Please upload a JPEG, PNG, or WebP photo.',
      });
      return;
    }

    if (!rawBase64 || !/^[A-Za-z0-9+/=\s]+$/.test(rawBase64)) {
      res.status(400).json({ error: 'Missing or invalid base64 image data.' });
      return;
    }

    const decodedBytes = Buffer.from(rawBase64, 'base64');
    if (decodedBytes.byteLength === 0) {
      res.status(400).json({ error: 'Uploaded image is empty.' });
      return;
    }
    if (decodedBytes.byteLength > config.maxUploadBytes) {
      res.status(413).json({
        error: 'Photo exceeds maximum allowed upload size. Please retake or resize the photo.',
      });
      return;
    }

    try {
      const reading = await runLabelReader({
        config,
        imageBase64: rawBase64,
        mimeType,
      });

      const signedReading = signPayload({
        domain: 'label-reading',
        payload: reading,
        secret: config.hmacSecret,
        ttlMs: config.hmacTtlMs,
        nowMs: nowFn(),
      });

      const responseBody: ReadLabelResponse = { signedReading };
      res.status(200).json(responseBody);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Label reading failed.';
      logError('POST /api/read-label failed', { message });
      if (
        message.includes('GEMINI_API_KEY is not configured') ||
        message.includes('API_KEY_INVALID') ||
        message.includes('PERMISSION_DENIED')
      ) {
        res.status(503).json({
          error:
            'GEMINI_API_KEY is missing or invalid on the server. Please check Settings > Secrets.',
        });
        return;
      }
      res.status(502).json({
        error: `Could not read the label (${message.slice(0, 140)}). Please try again or ask your agriculture officer.`,
      });
    }
  });

  // POST /api/calculate-dose -> verifies HMAC-signed reading, runs deterministic safety & dose math, signs KN/HI text
  app.post('/api/calculate-dose', (req: Request, res: Response) => {
    const body = req.body as Partial<CalculateDoseRequest> | undefined;
    logFunctionCall('POST /api/calculate-dose', {
      crop: body?.crop,
      pest: body?.pest,
      plotAcres: body?.plotAcres,
      tankLitres: body?.tankLitres,
      language: body?.language,
    });

    const currentNow = nowFn();

    // 1. Verify HMAC signature and expiry on the label reading BEFORE anything else
    const sigCheck = verifySignedPayload({
      domain: 'label-reading',
      envelope: body?.signedReading,
      secret: config.hmacSecret,
      nowMs: currentNow,
    });

    if (!sigCheck.valid || !body?.signedReading) {
      res.status(403).json({
        error: `Invalid or expired label reading (${sigCheck.reason ?? 'invalid'}). Please retake the photo.`,
      });
      return;
    }

    if (!isSupportedLanguage(body.language)) {
      res.status(400).json({ error: 'Language must be "kn" (Kannada) or "hi" (Hindi).' });
      return;
    }

    const language = body.language;
    const plotAcres = Number(body.plotAcres);
    const tankLitres = Number(body.tankLitres);
    const pest = typeof body.pest === 'string' ? body.pest.trim() : '';

    if (
      !isSupportedCrop(body.crop) ||
      !pest ||
      !Number.isFinite(plotAcres) ||
      plotAcres <= 0 ||
      plotAcres > 10_000 ||
      !Number.isFinite(tankLitres) ||
      tankLitres <= 0 ||
      tankLitres > 5_000
    ) {
      const speech = buildRefusalSpeechPayload('invalid_farm_input', language);
      const signedSpeech = signPayload({
        domain: 'speech-text',
        payload: speech,
        secret: config.hmacSecret,
        ttlMs: config.hmacTtlMs,
        nowMs: currentNow,
      });
      const refused: CalculateDoseResponse = {
        outcome: 'refused',
        isTestData: config.isTestData,
        reasonCode: 'invalid_farm_input',
        reasonDetail:
          'Crop, pest, plot size (acres), and sprayer tank size (litres) must all be valid positive values.',
        signedSpeech,
      };
      res.status(200).json(refused);
      return;
    }

    // 2. Load official CSV dataset and run strict safety & approved-use checks
    const dataset = loadCsvDataset(config.dataDir);
    const safetyOutcome = checkSafetyAndMatch({
      dataset,
      reading: body.signedReading.payload,
      crop: body.crop,
      pest,
    });

    if (!safetyOutcome.approved) {
      const speech = buildRefusalSpeechPayload(safetyOutcome.reasonCode, language);
      const signedSpeech = signPayload({
        domain: 'speech-text',
        payload: speech,
        secret: config.hmacSecret,
        ttlMs: config.hmacTtlMs,
        nowMs: currentNow,
      });
      const refused: CalculateDoseResponse = {
        outcome: 'refused',
        isTestData: config.isTestData,
        reasonCode: safetyOutcome.reasonCode,
        reasonDetail: `${safetyOutcome.reasonDetail} Please ask your agriculture officer.`,
        ...(safetyOutcome.matchedBannedRow
          ? { matchedBannedStatus: safetyOutcome.matchedBannedRow.status }
          : {}),
        signedSpeech,
      };
      res.status(200).json(refused);
      return;
    }

    // 3. Calculate deterministic dose in code and sign fixed KN/HI template text
    const dose = calculateDose({
      row: safetyOutcome.matchedRow,
      plotAcres,
      tankLitres,
    });
    const speech = buildApprovedSpeechPayload(dose, language);
    const signedSpeech = signPayload({
      domain: 'speech-text',
      payload: speech,
      secret: config.hmacSecret,
      ttlMs: config.hmacTtlMs,
      nowMs: currentNow,
    });

    const approved: CalculateDoseResponse = {
      outcome: 'approved',
      isTestData: config.isTestData,
      dose,
      signedSpeech,
    };
    res.status(200).json(approved);
  });

  // POST /api/speak -> accepts ONLY server-signed template text and returns audio/wav
  app.post('/api/speak', async (req: Request, res: Response) => {
    const body = req.body as Partial<SpeakRequest> | undefined;
    logFunctionCall('POST /api/speak', {
      language: body?.signedSpeech?.payload?.language,
    });

    if (!body?.signedSpeech) {
      res.status(403).json({
        error: 'Missing signed speech payload.',
      });
      return;
    }

    // Always verify HMAC signature before invoking any synthesizer
    const preCheck = verifySignedPayload({
      domain: 'speech-text',
      envelope: body.signedSpeech,
      secret: config.hmacSecret,
      nowMs: nowFn(),
    });
    if (!preCheck.valid) {
      res.status(403).json({
        error: `Invalid or expired speech signature (${preCheck.reason ?? 'invalid'}).`,
      });
      return;
    }

    try {
      const wavBuffer = await runTtsSynthesizer({
        config,
        signedSpeech: body.signedSpeech,
        nowMs: nowFn(),
      });
      res.status(200);
      res.setHeader('Content-Type', 'audio/wav');
      res.setHeader('Cache-Control', 'no-store');
      res.send(wavBuffer);
    } catch (err) {
      if (err instanceof SpeechSignatureError) {
        res.status(err.statusCode).json({ error: err.message });
        return;
      }
      const message = err instanceof Error ? err.message : 'Speech synthesis failed.';
      logError('POST /api/speak failed', { message });
      res.status(502).json({
        error: 'Audio playback is temporarily unavailable. Please read the guidance shown on screen.',
      });
    }
  });

  // Return JSON 404 for unknown /api/* routes
  app.use('/api', (req: Request, res: Response) => {
    res.status(404).json({ error: `Unknown API endpoint: ${req.method} ${req.originalUrl}` });
  });

  // Handle JSON parse & payload-too-large errors cleanly
  app.use(
    (
      err: Error & { status?: number; type?: string },
      _req: Request,
      res: Response,
      _next: NextFunction,
    ) => {
      if (err?.type === 'entity.too.large' || err?.status === 413) {
        logWarn('Rejected oversized request body', { maxUploadBytes: config.maxUploadBytes });
        res.status(413).json({
          error: 'Uploaded file is too large. Please take a closer photo and try again.',
        });
        return;
      }
      if (err instanceof SyntaxError && 'body' in err) {
        res.status(400).json({ error: 'Invalid JSON request body.' });
        return;
      }
      logError('Unhandled Express error', { message: err?.message ?? 'Unknown error' });
      res.status(500).json({ error: 'Internal server error.' });
    },
  );

  return app;
}
