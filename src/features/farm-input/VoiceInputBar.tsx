/**
 * Spoken farm-input bar mounted at the top of Step 1 (Crop & Plot).
 * Use cases: Lets low-literacy farmers speak their crop, pest, plot size, and
 * sprayer tank size in Kannada, Hindi, or English; calls POST /api/parse-voice
 * and applies non-null parsed fields directly into the editable form controls.
 */

import { useCallback, useRef, useState } from 'react';
import { InlineAlert } from '@/components/InlineAlert.tsx';
import { useVoiceRecorder } from '@/hooks/useVoiceRecorder.ts';
import type { RecordedVoiceClip, VoiceRecorderErrorCode } from '@/hooks/useVoiceRecorder.ts';
import type { LocalizedStrings } from '@/i18n/uiStrings.ts';
import { getNetworkErrorMessage, readApiJson } from '@/lib/apiError.ts';
import { postParseVoice } from '@/services/api.ts';
import type { ParsedVoiceFields, ParseVoiceResponse, SupportedLanguage } from '@/types.ts';

export interface VoiceInputBarProps {
  strings: LocalizedStrings;
  language: SupportedLanguage;
  disabled: boolean;
  onParsed: (fields: ParsedVoiceFields) => void;
}

/**
 * Formats an elapsed or maximum second count as m:ss for tabular display.
 */
function formatTimer(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

/**
 * Renders the industrial agri-tech voice input strip with live timer and transcript preview.
 */
export function VoiceInputBar({
  strings,
  language,
  disabled,
  onParsed,
}: VoiceInputBarProps) {
  const [isParsing, setIsParsing] = useState<boolean>(false);
  const [transcript, setTranscript] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [canRetryClip, setCanRetryClip] = useState<boolean>(false);
  const lastClipRef = useRef<RecordedVoiceClip | null>(null);

  /**
   * Maps local MediaRecorder failure codes to concise localized messages.
   */
  const handleRecorderError = useCallback(
    (code: VoiceRecorderErrorCode) => {
      setCanRetryClip(false);
      lastClipRef.current = null;
      if (code === 'unsupported') {
        setVoiceError(strings.voiceUnsupportedError);
      } else if (code === 'permission_denied') {
        setVoiceError(strings.voicePermissionDeniedError);
      } else if (code === 'too_large') {
        setVoiceError(strings.voiceTooLargeError);
      } else if (code === 'empty') {
        setVoiceError(strings.voiceNothingHeardError);
      } else {
        setVoiceError(strings.voiceParseFailedError);
      }
    },
    [strings],
  );

  /**
   * Sends the finished audio clip to POST /api/parse-voice and applies any recognized fields.
   */
  const handleClipReady = useCallback(
    async (clip: RecordedVoiceClip) => {
      lastClipRef.current = clip;
      setVoiceError(null);
      setCanRetryClip(false);
      setTranscript(null);
      setIsParsing(true);

      try {
        const res = await postParseVoice({
          audioBase64: clip.audioBase64,
          mimeType: clip.mimeType,
          language,
        });
        const parsedResp = await readApiJson<ParseVoiceResponse>(
          res,
          strings.voiceParseFailedError,
        );

        if (!parsedResp.ok) {
          setVoiceError(parsedResp.error);
          setCanRetryClip(parsedResp.retryable);
          return;
        }

        const parsed = parsedResp.data.parsed;
        if (!parsed) {
          setVoiceError(strings.voiceParseFailedError);
          setCanRetryClip(true);
          return;
        }

        const hasAnyField =
          parsed.crop !== null ||
          parsed.pest !== null ||
          parsed.plotAcres !== null ||
          parsed.tankLitres !== null;

        if (parsed.transcript) {
          setTranscript(parsed.transcript);
        }

        if (!hasAnyField) {
          setVoiceError(strings.voiceNothingHeardError);
          setCanRetryClip(false);
          return;
        }

        lastClipRef.current = null;
        onParsed(parsed);
      } catch {
        setVoiceError(getNetworkErrorMessage(strings.voiceParseFailedError));
        setCanRetryClip(true);
      } finally {
        setIsParsing(false);
      }
    },
    [language, onParsed, strings],
  );

  const {
    isSupported,
    isRecording,
    elapsedSeconds,
    maxSeconds,
    startRecording,
    stopRecording,
    cancelRecording,
  } = useVoiceRecorder({
    onClipReady: (clip) => {
      void handleClipReady(clip);
    },
    onError: handleRecorderError,
  });

  if (!isSupported) {
    return null;
  }

  return (
    <div className="space-y-2.5">
      <div
        className={`rounded-[8px] border px-3.5 py-3 ${
          isRecording
            ? 'border-[var(--accent-selected-border)] bg-[var(--accent-selected-bg)]'
            : 'border-[var(--border-default)] bg-[var(--bg-subtle)]'
        }`}
      >
        {!isRecording ? (
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0 space-y-0.5">
              <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                {strings.voiceInputTitle}
              </p>
              <p className="text-xs text-[var(--text-muted)] leading-4">
                {isParsing ? strings.voiceParsingStatus : strings.voiceInputHint}
              </p>
            </div>

            <button
              type="button"
              disabled={disabled || isParsing}
              onClick={() => {
                setVoiceError(null);
                setCanRetryClip(false);
                setTranscript(null);
                void startRecording();
              }}
              className="inline-flex min-h-[44px] shrink-0 items-center justify-center gap-2 rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] hover:border-[var(--border-strong)] hover:bg-[var(--bg-muted)] disabled:opacity-50 whitespace-nowrap"
            >
              <svg
                className="h-4 w-4 text-[var(--accent-primary)]"
                viewBox="0 0 16 16"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                aria-hidden="true"
              >
                <rect x="5.5" y="2" width="5" height="7.5" rx="2.5" />
                <path d="M3.5 7.75a4.5 4.5 0 0 0 9 0M8 12.25V14.5M5.75 14.5h4.5" strokeLinecap="round" />
              </svg>
              {isParsing ? strings.voiceParsingStatus : strings.voiceStartButton}
            </button>
          </div>
        ) : (
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex items-center gap-2.5 min-w-0">
              <span
                className="inline-block h-2.5 w-2.5 shrink-0 rounded-full bg-[var(--status-error-text)] animate-pulse"
                aria-hidden="true"
              />
              <span className="text-sm font-semibold text-[var(--text-primary)]">
                {strings.voiceRecordingStatus}
              </span>
              <span
                className="text-xs font-medium tabular-nums text-[var(--text-secondary)]"
                aria-live="off"
              >
                {formatTimer(elapsedSeconds)} / {formatTimer(maxSeconds)}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={cancelRecording}
                className="min-h-[44px] rounded-[6px] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-2 text-xs font-medium text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] whitespace-nowrap"
              >
                {strings.voiceCancelButton}
              </button>
              <button
                type="button"
                onClick={stopRecording}
                className="inline-flex min-h-[44px] items-center justify-center gap-1.5 rounded-[6px] bg-[var(--accent-primary)] px-3.5 py-2 text-sm font-semibold text-[var(--accent-primary-fg)] hover:bg-[var(--accent-primary-hover)] whitespace-nowrap"
              >
                <svg
                  className="h-3.5 w-3.5"
                  viewBox="0 0 14 14"
                  fill="currentColor"
                  aria-hidden="true"
                >
                  <rect x="2.5" y="2.5" width="9" height="9" rx="1.5" />
                </svg>
                {strings.voiceStopButton}
              </button>
            </div>
          </div>
        )}
      </div>

      {transcript && !voiceError && (
        <div className="flex items-start justify-between gap-3 rounded-[8px] border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-3 py-2.5">
          <div className="min-w-0 space-y-0.5 text-xs">
            <p className="font-medium text-[var(--status-success-text)]">
              {strings.voiceHeardPrefix}: &ldquo;{transcript}&rdquo;
            </p>
            <p className="text-[var(--text-secondary)]">{strings.voiceReviewHint}</p>
          </div>
          <button
            type="button"
            onClick={() => setTranscript(null)}
            aria-label={strings.dismissLabel}
            className="flex min-h-[32px] min-w-[32px] shrink-0 items-center justify-center rounded-[6px] text-[var(--text-muted)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
          >
            <svg className="h-3.5 w-3.5" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.75">
              <path d="M4 4l8 8M12 4l-8 8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      )}

      {voiceError && (
        <InlineAlert
          tone="error"
          message={voiceError}
          retryLabel={strings.retryLabel}
          dismissLabel={strings.dismissLabel}
          onRetry={
            canRetryClip && lastClipRef.current && !isParsing
              ? () => {
                  const clip = lastClipRef.current;
                  if (clip) {
                    void handleClipReady(clip);
                  }
                }
              : undefined
          }
          onDismiss={() => {
            setVoiceError(null);
            setCanRetryClip(false);
          }}
        />
      )}
    </div>
  );
}
