/**
 * Shared server-side Google GenAI client factory for LabelBol.
 * Use cases: Initializes @google/genai SDK clients strictly on the Node.js server
 * using process.env.GEMINI_API_KEY (never exposed to browser code or logs).
 * Provides separate clients for Interactions API (v1 default) and Decisions API (v1beta).
 */

import { GoogleGenAI } from '@google/genai';
import type { AppConfig } from './config.ts';
import { logFunctionCall } from './logger.ts';

let cachedInteractionsClient: { key: string; client: GoogleGenAI } | null = null;
let cachedDecisionsClient: { key: string; client: GoogleGenAI } | null = null;

/**
 * Returns a configured GoogleGenAI client for ai.interactions.create calls.
 * Throws an explicit error if GEMINI_API_KEY is not configured on the server.
 */
export function getInteractionsClient(config: AppConfig): GoogleGenAI {
  logFunctionCall('getInteractionsClient', {
    hasApiKey: Boolean(config.geminiApiKey),
  });

  if (!config.geminiApiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  if (cachedInteractionsClient && cachedInteractionsClient.key === config.geminiApiKey) {
    return cachedInteractionsClient.client;
  }

  const client = new GoogleGenAI({
    apiKey: config.geminiApiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  cachedInteractionsClient = { key: config.geminiApiKey, client };
  return client;
}

/**
 * Returns a configured GoogleGenAI client targeting v1beta for ai.decisions.create
 * (reserved for the post-core gemini-decision-1 readability gate).
 */
export function getDecisionsClient(config: AppConfig): GoogleGenAI {
  logFunctionCall('getDecisionsClient', {
    hasApiKey: Boolean(config.geminiApiKey),
  });

  if (!config.geminiApiKey) {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }

  if (cachedDecisionsClient && cachedDecisionsClient.key === config.geminiApiKey) {
    return cachedDecisionsClient.client;
  }

  const client = new GoogleGenAI({
    apiKey: config.geminiApiKey,
    apiVersion: 'v1beta',
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
  cachedDecisionsClient = { key: config.geminiApiKey, client };
  return client;
}
