/**
 * Main Node.js server entrypoint for LabelBol.
 * Use cases:
 * - In local/preview development ("npm run dev" -> "tsx server.ts"), mounts Vite
 *   middleware after /api/* routes on 0.0.0.0:3000.
 * - In Cloud Run production ("npm start" -> "node server.ts"), serves the built
 *   client bundle strictly from dist/ without exposing data/ or public/ folders.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { createApp } from './server/app.ts';
import { loadConfig } from './server/config.ts';
import { logError, logFunctionCall, logWarn } from './server/logger.ts';
import { isHmacSecretValid } from './server/signer.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/**
 * Initializes and starts the HTTP server on 0.0.0.0:${PORT || 3000}.
 */
export async function startServer(): Promise<void> {
  const config = loadConfig();
  const app = createApp(config);

  if (config.isProduction && !isHmacSecretValid(config.hmacSecret)) {
    logWarn(
      'Starting in production without a valid 32+ char HMAC_SECRET; /api/* routes will return 503 until set.',
    );
  }

  const distDir = path.resolve(__dirname, 'dist');
  const distIndexHtml = path.join(distDir, 'index.html');
  const isDevCommand = process.env.npm_lifecycle_event === 'dev';
  const useViteDevMiddleware =
    !config.isProduction && (isDevCommand || !fs.existsSync(distIndexHtml));

  const rootFaviconPath = path.resolve(__dirname, 'favicon.ico');
  app.get('/favicon.ico', (_req, res) => {
    if (fs.existsSync(rootFaviconPath)) {
      res.sendFile(rootFaviconPath);
      return;
    }
    res.status(204).end();
  });

  if (useViteDevMiddleware) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    app.use(express.static(distDir, { index: false }));
    app.use((req, res, next) => {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        next();
        return;
      }
      if (!fs.existsSync(distIndexHtml)) {
        res.status(503).send('Client bundle not built. Run npm run build first.');
        return;
      }
      res.sendFile(distIndexHtml);
    });
  }

  app.listen(config.port, '0.0.0.0', () => {
    logFunctionCall('server.listening', {
      port: config.port,
      isProduction: config.isProduction,
      dataDir: config.dataDir,
      isTestData: config.isTestData,
      mode: useViteDevMiddleware ? 'vite-dev-middleware' : 'static-dist',
    });
  });
}

startServer().catch((err: unknown) => {
  logError('Fatal server startup failure', {
    message: err instanceof Error ? err.message : String(err),
  });
  process.exit(1);
});
