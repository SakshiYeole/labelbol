/**
 * Server-side speech synthesis service for LabelBol using the Gemini Interactions API.
 * Use cases: Verifies the HMAC-SHA256 signature and expiry on server-generated
 * Kannada or Hindi template text before calling gemini-3.8-flash-tts with store=false,
 * returning a complete unary WAV buffer and rejecting any unsigned or tampered text.
 */

import type { SignedEnvelope, SpeechPayload } from '../src/shared/types.ts';
import type { AppConfig } from './config.ts';
import { getInteractionsClient } from './geminiClient.ts';
import { logFunctionCall, logGeminiCall } from './logger.ts';
import { verifySignedPayload } from './signer.ts';

export class SpeechSignatureError extends Error {
  public readonly statusCode = 403;

  /**
   * Creates a 403 error when /api/speak receives an unsigned, tampered, or expired payload.
   */
  constructor(reason: string) {
    super(`Rejected speech synthesis request (${reason}).`);
    this.name = 'SpeechSignatureError';
  }
}

/**
 * Verifies the signed speech envelope and synthesizes WAV audio using gemini-3.8-flash-tts
 * via ai.interactions.create with store=false.
 */
export async function synthesizeSignedSpeech(params: {
  config: AppConfig;
  signedSpeech: SignedEnvelope<SpeechPayload>;
  nowMs?: number;
}): Promise<Buffer> {
  const { config, signedSpeech, nowMs } = params;
  logFunctionCall('synthesizeSignedSpeech', {
    model: config.ttsModel,
    language: signedSpeech?.payload?.language,
  });

  const verification = verifySignedPayload({
    domain: 'speech-text',
    envelope: signedSpeech,
    secret: config.hmacSecret,
    nowMs,
  });

  if (!verification.valid) {
    throw new SpeechSignatureError(verification.reason ?? 'invalid_signature');
  }

  const speechPayload = signedSpeech.payload;
  if (
    !speechPayload ||
    (speechPayload.language !== 'kn' && speechPayload.language !== 'hi') ||
    typeof speechPayload.text !== 'string' ||
    speechPayload.text.trim().length === 0
  ) {
    throw new SpeechSignatureError('invalid_payload');
  }

  const ai = getInteractionsClient(config);
  const bcp47Language = speechPayload.language === 'kn' ? 'kn-IN' : 'hi-IN';

  const inputPayload = [
    {
      type: 'text' as const,
      text: speechPayload.text,
      annotations: [
        {
          type: 'speech_metadata' as const,
          style: 'Clear, calm, steady agricultural safety guidance',
        },
      ],
    },
  ];

  const generationConfig = {
    speech_config: [
      {
        language: bcp47Language,
        voice: 'Kore',
      },
    ],
  };

  const requestConfigLog = {
    store: false,
    response_format: { type: 'audio' },
    generation_config: generationConfig,
  };

  try {
    const interaction = await ai.interactions.create({
      model: config.ttsModel,
      store: false,
      input: inputPayload,
      response_format: { type: 'audio' },
      generation_config: generationConfig,
    });

    const audioBase64 = interaction.output_audio?.data;
    if (!audioBase64 || typeof audioBase64 !== 'string') {
      throw new Error('Gemini TTS interaction returned no audio output.');
    }

    const wavBuffer = Buffer.from(audioBase64, 'base64');

    logGeminiCall({
      operation: 'synthesizeSignedSpeech',
      model: config.ttsModel,
      prompt: inputPayload,
      config: requestConfigLog,
      output: {
        mimeType: interaction.output_audio?.mime_type ?? 'audio/wav',
        audioBase64,
        wavByteLength: wavBuffer.byteLength,
      },
    });

    return wavBuffer;
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    logGeminiCall({
      operation: 'synthesizeSignedSpeech',
      model: config.ttsModel,
      prompt: inputPayload,
      config: requestConfigLog,
      error: message,
    });
    throw err;
  }
}
