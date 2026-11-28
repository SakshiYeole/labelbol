/**
 * Browser MediaRecorder hook for short spoken farm-input clips (up to 15 seconds).
 * Use cases: Captures audio on Android Chrome, iOS Safari, and desktop browsers
 * using the best supported MIME format, enforces duration and byte size caps,
 * stops microphone tracks cleanly on exit, and encodes the clip as base64.
 */

import { useCallback, useEffect, useRef, useState } from 'react';

export const MAX_VOICE_DURATION_MS = 15_000;
export const MAX_VOICE_BYTES = 1_048_576; // 1 MiB (matches server MAX_VOICE_UPLOAD_BYTES)

const PREFERRED_AUDIO_MIME_TYPES = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4;codecs=mp4a.40.2',
  'audio/mp4',
  'audio/ogg;codecs=opus',
  'audio/ogg',
];

export type VoiceRecorderErrorCode =
  | 'unsupported'
  | 'permission_denied'
  | 'too_large'
  | 'empty'
  | 'failed';

export interface RecordedVoiceClip {
  audioBase64: string;
  mimeType: string;
  byteLength: number;
}

export interface UseVoiceRecorderOptions {
  onClipReady: (clip: RecordedVoiceClip) => void;
  onError: (code: VoiceRecorderErrorCode) => void;
}

export interface UseVoiceRecorderResult {
  isSupported: boolean;
  isRecording: boolean;
  elapsedSeconds: number;
  maxSeconds: number;
  startRecording: () => Promise<void>;
  stopRecording: () => void;
  cancelRecording: () => void;
}

/**
 * Selects the best supported MediaRecorder audio MIME type for the current device.
 */
function pickSupportedAudioMimeType(): string | undefined {
  if (typeof MediaRecorder === 'undefined' || typeof MediaRecorder.isTypeSupported !== 'function') {
    return undefined;
  }
  for (const candidate of PREFERRED_AUDIO_MIME_TYPES) {
    if (MediaRecorder.isTypeSupported(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

/**
 * Converts a recorded audio Blob into a raw base64 string (without data URL prefix).
 */
function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result !== 'string') {
        reject(new Error('Could not read recorded audio.'));
        return;
      }
      const commaIdx = reader.result.indexOf(',');
      resolve(commaIdx >= 0 ? reader.result.slice(commaIdx + 1) : reader.result);
    };
    reader.onerror = () => reject(new Error('Could not encode recorded audio.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Provides safe microphone recording controls with automatic 15s cutoff and track cleanup.
 */
export function useVoiceRecorder({
  onClipReady,
  onError,
}: UseVoiceRecorderOptions): UseVoiceRecorderResult {
  const [isRecording, setIsRecording] = useState<boolean>(false);
  const [elapsedSeconds, setElapsedSeconds] = useState<number>(0);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const cancelledRef = useRef<boolean>(false);
  const tickTimerRef = useRef<number | null>(null);
  const maxTimerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);

  const onClipReadyRef = useRef(onClipReady);
  const onErrorRef = useRef(onError);
  useEffect(() => {
    onClipReadyRef.current = onClipReady;
    onErrorRef.current = onError;
  }, [onClipReady, onError]);

  const isSupported =
    typeof window !== 'undefined' &&
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia) &&
    typeof MediaRecorder !== 'undefined';

  /**
   * Clears active timers and releases any open microphone tracks.
   */
  const cleanupResources = useCallback(() => {
    if (tickTimerRef.current !== null) {
      window.clearInterval(tickTimerRef.current);
      tickTimerRef.current = null;
    }
    if (maxTimerRef.current !== null) {
      window.clearTimeout(maxTimerRef.current);
      maxTimerRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    recorderRef.current = null;
    setIsRecording(false);
    setElapsedSeconds(0);
  }, []);

  useEffect(() => {
    return () => {
      cancelledRef.current = true;
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // Ignore stop errors during unmount
        }
      }
      cleanupResources();
    };
  }, [cleanupResources]);

  /**
   * Requests microphone access and begins recording an audio clip up to 15 seconds.
   */
  const startRecording = useCallback(async () => {
    if (!isSupported) {
      onErrorRef.current('unsupported');
      return;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      return;
    }

    let stream: MediaStream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
        onErrorRef.current('permission_denied');
      } else {
        onErrorRef.current('failed');
      }
      return;
    }

    streamRef.current = stream;
    chunksRef.current = [];
    cancelledRef.current = false;

    const chosenMime = pickSupportedAudioMimeType();
    let recorder: MediaRecorder;
    try {
      recorder = chosenMime
        ? new MediaRecorder(stream, { mimeType: chosenMime, audioBitsPerSecond: 32_000 })
        : new MediaRecorder(stream);
    } catch {
      try {
        recorder = chosenMime ? new MediaRecorder(stream, { mimeType: chosenMime }) : new MediaRecorder(stream);
      } catch {
        cleanupResources();
        onErrorRef.current('unsupported');
        return;
      }
    }

    recorderRef.current = recorder;

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data && event.data.size > 0) {
        chunksRef.current.push(event.data);
      }
    };

    recorder.onerror = () => {
      cancelledRef.current = true;
      cleanupResources();
      onErrorRef.current('failed');
    };

    recorder.onstop = () => {
      const wasCancelled = cancelledRef.current;
      const resolvedMime =
        chunksRef.current.find((chunk) => chunk.type)?.type ||
        recorder.mimeType ||
        chosenMime ||
        'audio/webm';
      const recordedBlob = new Blob(chunksRef.current, { type: resolvedMime });
      chunksRef.current = [];
      cleanupResources();

      if (wasCancelled) {
        return;
      }
      if (recordedBlob.size === 0) {
        onErrorRef.current('empty');
        return;
      }
      if (recordedBlob.size > MAX_VOICE_BYTES) {
        onErrorRef.current('too_large');
        return;
      }

      void blobToBase64(recordedBlob)
        .then((audioBase64) => {
          onClipReadyRef.current({
            audioBase64,
            mimeType: resolvedMime,
            byteLength: recordedBlob.size,
          });
        })
        .catch(() => {
          onErrorRef.current('failed');
        });
    };

    startedAtRef.current = Date.now();
    setElapsedSeconds(0);
    setIsRecording(true);
    recorder.start(250);

    tickTimerRef.current = window.setInterval(() => {
      const secs = Math.min(
        Math.floor((Date.now() - startedAtRef.current) / 1000),
        Math.floor(MAX_VOICE_DURATION_MS / 1000),
      );
      setElapsedSeconds(secs);
    }, 250);

    maxTimerRef.current = window.setTimeout(() => {
      if (recorderRef.current && recorderRef.current.state === 'recording') {
        recorderRef.current.stop();
      }
    }, MAX_VOICE_DURATION_MS);
  }, [cleanupResources, isSupported]);

  /**
   * Stops recording and emits the captured audio clip for server parsing.
   */
  const stopRecording = useCallback(() => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    } else {
      cleanupResources();
    }
  }, [cleanupResources]);

  /**
   * Cancels the active recording without emitting any audio clip.
   */
  const cancelRecording = useCallback(() => {
    cancelledRef.current = true;
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    } else {
      cleanupResources();
    }
  }, [cleanupResources]);

  return {
    isSupported,
    isRecording,
    elapsedSeconds,
    maxSeconds: Math.floor(MAX_VOICE_DURATION_MS / 1000),
    startRecording,
    stopRecording,
    cancelRecording,
  };
}
