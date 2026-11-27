/**
 * Express application factory for LabelBol.
 * Use cases: Wires Cloud Run proxy trust, path-confinement guards blocking
 * /data and /assets/aistudio exposure, upload size limits, per-IP and hourly
 * instance rate limits, mandatory production HMAC_SECRET checks, and API routes.
 */

import express from 'express';
import type { Express, NextFunction, Request, Response } from 'express';
import type { HealthResponse, MetadataResponse } from '../src/shared/types.ts';
import type { AppConfig } from './config.ts';
import { logError, logFunctionCall, logWarn } from './logger.ts';
import { createRateLimiter } from './rateLimiter.ts';
import { isHmacSecretValid } from './signer.ts';

export interface CreateAppOptions {
  nowFn?: () => number;
}

/**
 * Builds and returns a configured Express application without binding a network port,
 * allowing fast deterministic testing as well as Cloud Run hosting.
 */
export function createApp(
  config: AppConfig,
  options: CreateAppOptions = {},
): Express {
  const app = express();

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

  app.use(express.json({ limit: config.maxUploadBytes }));

  // Lightweight Cloud Run health check (exempt from hourly instance request quota)
  app.get('/api/health', (_req: Request, res: Response) => {
    const body: HealthResponse = {
      ok: true,
      isProduction: config.isProduction,
      isTestData: config.isTestData,
      hmacConfigured: isHmacSecretValid(config.hmacSecret),
    };
    res.status(200).json(body);
  });

  const rateLimiter = createRateLimiter({
    perIpMaxRpm: config.perIpMaxRpm,
    instanceMaxRequestsPerHour: config.instanceMaxRequestsPerHour,
    nowFn: options.nowFn,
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

  // Step 1 metadata shell (Step 4 connects pestsByCrop to csvLoader)
  app.get('/api/metadata', (_req: Request, res: Response) => {
    logFunctionCall('GET /api/metadata', {
      dataDir: config.dataDir,
      isTestData: config.isTestData,
    });
    const body: MetadataResponse = {
      isTestData: config.isTestData,
      crops: ['rice', 'cotton'],
      pestsByCrop: {
        rice: ['other / not sure'],
        cotton: ['other / not sure'],
      },
    };
    res.status(200).json(body);
  });

  // Return JSON 404 for unknown /api/* routes
  app.use('/api', (req: Request, res: Response) => {
    res.status(404).json({ error: `Unknown API endpoint: ${req.method} ${req.originalUrl}` });
  });

  // Handle JSON parse & payload-too-large errors cleanly
  app.use((err: Error & { status?: number; type?: string }, _req: Request, res: Response, _next: NextFunction) => {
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
  });

  return app;
}
