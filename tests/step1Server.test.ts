/**
 * Automated Step 1 verification suite for LabelBol.
 * Use cases: Verifies HMAC-SHA256 signing/tamper/domain/expiry, mandatory
 * production HMAC_SECRET enforcement, Cloud Run real-IP per-minute rate limiting,
 * hourly resetting INSTANCE_MAX_REQUESTS cap, logger redaction, non-exposure of
 * data/photo paths, and native "node server.ts" production startup.
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import type { AddressInfo } from 'node:net';
import test from 'node:test';
import { createApp } from '../server/app.ts';
import { loadConfig } from '../server/config.ts';
import { redactSensitiveData } from '../server/logger.ts';
import { signPayload, verifySignedPayload } from '../server/signer.ts';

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

test('loadConfig defaults PER_IP_MAX_RPM=60, INSTANCE_MAX_REQUESTS=500, DATA_DIR=data', () => {
  const cfg = loadConfig({});
  assert.equal(cfg.perIpMaxRpm, 60);
  assert.equal(cfg.instanceMaxRequestsPerHour, 500);
  assert.equal(cfg.dataDir, 'data');
  assert.equal(cfg.isTestData, false);
  assert.equal(cfg.enableDecisionCheck, false);
  assert.equal(cfg.labelModel, 'gemini-4-hydrogen');
  assert.equal(cfg.decisionModel, 'gemini-decision-1');
  assert.equal(cfg.ttsModel, 'gemini-3.8-flash-tts');
});

test('HMAC signer accepts valid payload and rejects tampered, wrong-domain, or expired payloads', () => {
  const now = 1_700_000_000_000;
  const signed = signPayload({
    domain: 'label-reading',
    payload: { ingredient: 'Buprofezin', strength: 25, formulation: 'SC' },
    secret: TEST_SECRET,
    ttlMs: 60_000,
    nowMs: now,
  });

  const ok = verifySignedPayload({
    domain: 'label-reading',
    envelope: signed,
    secret: TEST_SECRET,
    nowMs: now + 30_000,
  });
  assert.equal(ok.valid, true);

  // Tampered payload
  const tampered = verifySignedPayload({
    domain: 'label-reading',
    envelope: {
      ...signed,
      payload: { ingredient: 'Buprofezin', strength: 50, formulation: 'SC' },
    },
    secret: TEST_SECRET,
    nowMs: now + 1_000,
  });
  assert.equal(tampered.valid, false);
  assert.equal(tampered.reason, 'bad_signature');

  // Wrong domain (label signature must never pass speech check)
  const wrongDomain = verifySignedPayload({
    domain: 'speech-text',
    envelope: signed,
    secret: TEST_SECRET,
    nowMs: now + 1_000,
  });
  assert.equal(wrongDomain.valid, false);
  assert.equal(wrongDomain.reason, 'bad_signature');

  // Expired payload
  const expired = verifySignedPayload({
    domain: 'label-reading',
    envelope: signed,
    secret: TEST_SECRET,
    nowMs: now + 60_001,
  });
  assert.equal(expired.valid, false);
  assert.equal(expired.reason, 'expired');
});

test('Production mode requires HMAC_SECRET and refuses /api/* when missing', async () => {
  const prodMissingSecret = loadConfig({
    NODE_ENV: 'production',
    HMAC_SECRET: '',
  });
  assert.equal(prodMissingSecret.isProduction, true);
  assert.equal(prodMissingSecret.hmacSecret, '');

  const app = createApp(prodMissingSecret);
  const srv = await startEphemeralServer(app);
  try {
    const healthRes = await fetch(`${srv.baseUrl}/api/health`);
    assert.equal(healthRes.status, 200);
    const healthBody = await healthRes.json();
    assert.equal(healthBody.hmacConfigured, false);

    const metaRes = await fetch(`${srv.baseUrl}/api/metadata`);
    assert.equal(metaRes.status, 503);
  } finally {
    await srv.close();
  }
});

test('Per-IP limit reads real Cloud Run X-Forwarded-For hop and ignores spoofed prefixes', async () => {
  let fakeNow = 1_000_000;
  const cfg = loadConfig({
    PER_IP_MAX_RPM: '2',
    INSTANCE_MAX_REQUESTS: '100',
    HMAC_SECRET: TEST_SECRET,
  });
  const app = createApp(cfg, { nowFn: () => fakeNow });
  const srv = await startEphemeralServer(app);

  try {
    // Same real client IP (203.0.113.50) sending different spoofed prefixes
    const r1 = await fetch(`${srv.baseUrl}/api/metadata`, {
      headers: { 'X-Forwarded-For': '1.1.1.1, 203.0.113.50' },
    });
    assert.equal(r1.status, 200);

    const r2 = await fetch(`${srv.baseUrl}/api/metadata`, {
      headers: { 'X-Forwarded-For': '2.2.2.2, 203.0.113.50' },
    });
    assert.equal(r2.status, 200);

    // 3rd request from real IP 203.0.113.50 within same minute must 429 despite new spoofed prefix
    const r3 = await fetch(`${srv.baseUrl}/api/metadata`, {
      headers: { 'X-Forwarded-For': '3.3.3.3, 203.0.113.50' },
    });
    assert.equal(r3.status, 429);

    // Different real client IP (198.51.100.9) still succeeds
    const rOther = await fetch(`${srv.baseUrl}/api/metadata`, {
      headers: { 'X-Forwarded-For': '198.51.100.9' },
    });
    assert.equal(rOther.status, 200);

    // Advance clock past 60s -> real IP 203.0.113.50 can make requests again
    fakeNow += 61_000;
    const rAfterMinute = await fetch(`${srv.baseUrl}/api/metadata`, {
      headers: { 'X-Forwarded-For': '203.0.113.50' },
    });
    assert.equal(rAfterMinute.status, 200);
  } finally {
    await srv.close();
  }
});

test('INSTANCE_MAX_REQUESTS caps total hourly requests and resets after 1 hour', async () => {
  let fakeNow = 10_000_000;
  const cfg = loadConfig({
    PER_IP_MAX_RPM: '50',
    INSTANCE_MAX_REQUESTS: '3',
    HMAC_SECRET: TEST_SECRET,
  });
  const app = createApp(cfg, { nowFn: () => fakeNow });
  const srv = await startEphemeralServer(app);

  try {
    for (let i = 1; i <= 3; i += 1) {
      const res = await fetch(`${srv.baseUrl}/api/metadata`, {
        headers: { 'X-Forwarded-For': `198.51.100.${i}` },
      });
      assert.equal(res.status, 200);
    }

    // 4th request within same hour hits instance cap even from a fresh IP
    const capped = await fetch(`${srv.baseUrl}/api/metadata`, {
      headers: { 'X-Forwarded-For': '198.51.100.99' },
    });
    assert.equal(capped.status, 429);

    // Advance 1 hour -> counter resets automatically
    fakeNow += 60 * 60 * 1000;
    const afterReset = await fetch(`${srv.baseUrl}/api/metadata`, {
      headers: { 'X-Forwarded-For': '198.51.100.99' },
    });
    assert.equal(afterReset.status, 200);
  } finally {
    await srv.close();
  }
});

test('Restricted paths (/data/*, /public/*, /assets/aistudio/*) return 404 and isTestData reflects DATA_DIR', async () => {
  const cfg = loadConfig({
    DATA_DIR: 'tests/fixtures',
    HMAC_SECRET: TEST_SECRET,
  });
  const app = createApp(cfg);
  const srv = await startEphemeralServer(app);

  try {
    const meta = await (await fetch(`${srv.baseUrl}/api/metadata`)).json();
    assert.equal(meta.isTestData, true);

    for (const blockedPath of [
      '/data/banned.csv',
      '/data/photos/sample.jpg',
      '/public/assets/aistudio/paraquat-24sl-sumax_547402db.jpg',
      '/assets/aistudio/paraquat-24sl-sumax_547402db.jpg',
    ]) {
      const res = await fetch(`${srv.baseUrl}${blockedPath}`);
      assert.equal(res.status, 404, `Expected 404 for ${blockedPath}`);
    }
  } finally {
    await srv.close();
  }
});

test('Logger redacts base64 media payloads, secrets, and client IPs', () => {
  const fakeBase64 = 'A'.repeat(400);
  const scrubbed = redactSensitiveData({
    model: 'gemini-4-hydrogen',
    apiKey: 'AIzaSecretKeyValue',
    hmacSecret: TEST_SECRET,
    clientIp: '203.0.113.50',
    input: [
      { type: 'image', data: fakeBase64, mime_type: 'image/jpeg' },
      { type: 'text', text: 'Read label' },
    ],
  }) as Record<string, unknown>;

  assert.equal(scrubbed.apiKey, '[REDACTED_SECRET]');
  assert.equal(scrubbed.hmacSecret, '[REDACTED_SECRET]');
  assert.equal(scrubbed.clientIp, '[REDACTED_SECRET]');
  const serialized = JSON.stringify(scrubbed);
  assert.equal(serialized.includes(fakeBase64), false);
  assert.equal(serialized.includes('AIzaSecretKeyValue'), false);
  assert.equal(serialized.includes('203.0.113.50'), false);
});

test('Native "node server.ts" boots cleanly in production mode on Node 22', async () => {
  const testPort = 34567;
  const child = spawn('node', ['server.ts'], {
    env: {
      ...process.env,
      PORT: String(testPort),
      NODE_ENV: 'production',
      HMAC_SECRET: TEST_SECRET,
      DATA_DIR: 'data',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    // Wait until server logs that it is listening
    await new Promise<void>((resolve, reject) => {
      const timeout = setTimeout(
        () => reject(new Error('Timed out waiting for node server.ts to start')),
        6_000,
      );
      child.stdout.on('data', (chunk: Buffer) => {
        if (chunk.toString().includes('server.listening')) {
          clearTimeout(timeout);
          resolve();
        }
      });
      child.stderr.on('data', (chunk: Buffer) => {
        const text = chunk.toString();
        if (text.toLowerCase().includes('error')) {
          clearTimeout(timeout);
          reject(new Error(`node server.ts stderr: ${text}`));
        }
      });
      child.on('exit', (code) => {
        if (code !== null && code !== 0) {
          clearTimeout(timeout);
          reject(new Error(`node server.ts exited early with code ${code}`));
        }
      });
    });

    const healthRes = await fetch(`http://127.0.0.1:${testPort}/api/health`);
    assert.equal(healthRes.status, 200);
    const health = await healthRes.json();
    assert.equal(health.ok, true);
    assert.equal(health.isProduction, true);
    assert.equal(health.hmacConfigured, true);
  } finally {
    child.kill('SIGTERM');
  }
});
