/**
 * HTTP calls to the LabelBol FastAPI backend. Each returns the raw Response so
 * callers decide how to handle status codes and bodies.
 */

import type {
  CalculateDoseRequest,
  ParseVoiceRequest,
  ReadLabelRequest,
  SpeakRequest,
} from '@/types.ts';

function postJson(url: string, body: unknown): Promise<Response> {
  return fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

export function getMetadata(): Promise<Response> {
  return fetch('/api/metadata');
}

export function postParseVoice(request: ParseVoiceRequest): Promise<Response> {
  return postJson('/api/parse-voice', request);
}

export function postReadLabel(request: ReadLabelRequest): Promise<Response> {
  return postJson('/api/read-label', request);
}

export function postCalculateDose(request: CalculateDoseRequest): Promise<Response> {
  return postJson('/api/calculate-dose', request);
}

export function postSpeak(request: SpeakRequest): Promise<Response> {
  return postJson('/api/speak', request);
}
