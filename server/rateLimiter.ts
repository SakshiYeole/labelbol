/**
 * Per-IP sliding-window rate limiter and per-instance hourly request cap.
 * Use cases: Protects Gemini-backed and server endpoints behind Cloud Run from
 * abuse and runaway quota spend. Reads the real client IP via Express req.ip
 * (configured with trust proxy = 1) and resets the instance counter every hour.
 */

import type { NextFunction, Request, Response } from 'express';
import { logFunctionCall, logWarn } from './logger.ts';

const ONE_MINUTE_MS = 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

export interface RateLimiterOptions {
  perIpMaxRpm: number;
  instanceMaxRequestsPerHour: number;
  nowFn?: () => number;
}

export interface RateLimiterInstance {
  middleware: (req: Request, res: Response, next: NextFunction) => void;
  getStats: () => {
    instanceCountInCurrentHour: number;
    trackedIpCount: number;
    hourWindowStartMs: number;
  };
}

/**
 * Extracts the real client IP address from an Express request behind Cloud Run
 * (requires app.set('trust proxy', 1) so spoofed leading X-Forwarded-For entries
 * are ignored).
 */
export function getClientIp(req: Request): string {
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  return ip.trim() || 'unknown';
}

/**
 * Creates an Express middleware enforcing both a per-IP per-minute sliding window
 * limit and an instance-wide hourly request cap that resets every hour.
 */
export function createRateLimiter(options: RateLimiterOptions): RateLimiterInstance {
  const nowFn = options.nowFn ?? (() => Date.now());
  const ipTimestamps = new Map<string, number[]>();
  let hourWindowStartMs = nowFn();
  let instanceCountInCurrentHour = 0;

  /**
   * Prunes expired per-IP request timestamps older than one minute.
   */
  function pruneAllIps(cutoffMs: number): void {
    for (const [key, timestamps] of ipTimestamps.entries()) {
      const recent = timestamps.filter((t) => t > cutoffMs);
      if (recent.length === 0) {
        ipTimestamps.delete(key);
      } else {
        ipTimestamps.set(key, recent);
      }
    }
  }

  /**
   * Express middleware checking instance hourly cap first, then per-IP RPM.
   */
  function middleware(req: Request, res: Response, next: NextFunction): void {
    const now = nowFn();

    // Reset hourly instance counter when an hour has elapsed
    if (now - hourWindowStartMs >= ONE_HOUR_MS) {
      const elapsedHours = Math.floor((now - hourWindowStartMs) / ONE_HOUR_MS);
      hourWindowStartMs += elapsedHours * ONE_HOUR_MS;
      instanceCountInCurrentHour = 0;
      pruneAllIps(now - ONE_MINUTE_MS);
      logFunctionCall('rateLimiter.hourlyReset', { hourWindowStartMs });
    }

    if (instanceCountInCurrentHour >= options.instanceMaxRequestsPerHour) {
      const retryAfterSec = Math.max(
        1,
        Math.ceil((hourWindowStartMs + ONE_HOUR_MS - now) / 1000),
      );
      logWarn('Instance hourly request cap reached', {
        cap: options.instanceMaxRequestsPerHour,
        retryAfterSec,
      });
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: 'Instance hourly request limit reached. Please try again later.',
      });
      return;
    }

    const clientIp = getClientIp(req);
    const minuteCutoff = now - ONE_MINUTE_MS;
    const prev = ipTimestamps.get(clientIp) ?? [];
    const recent = prev.filter((t) => t > minuteCutoff);

    if (recent.length >= options.perIpMaxRpm) {
      const oldestInWindow = recent[0] ?? now;
      const retryAfterSec = Math.max(
        1,
        Math.ceil((oldestInWindow + ONE_MINUTE_MS - now) / 1000),
      );
      logWarn('Per-IP rate limit exceeded', {
        perIpMaxRpm: options.perIpMaxRpm,
        retryAfterSec,
      });
      res.setHeader('Retry-After', String(retryAfterSec));
      res.status(429).json({
        error: 'Too many requests. Please wait a moment and try again.',
      });
      return;
    }

    recent.push(now);
    ipTimestamps.set(clientIp, recent);
    instanceCountInCurrentHour += 1;

    // Periodic cleanup when map grows
    if (ipTimestamps.size > 500) {
      pruneAllIps(minuteCutoff);
    }

    next();
  }

  /**
   * Returns non-sensitive operational counters for automated tests.
   */
  function getStats() {
    return {
      instanceCountInCurrentHour,
      trackedIpCount: ipTimestamps.size,
      hourWindowStartMs,
    };
  }

  return { middleware, getStats };
}
