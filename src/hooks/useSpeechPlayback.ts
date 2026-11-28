/**
 * Fetches, caches and plays the spoken guidance for a result. Cached audio is
 * dropped when the result changes or on unmount.
 */

import { useEffect, useRef, useState } from 'react';
import { getNetworkErrorMessage, readApiError } from '@/lib/apiError.ts';
import { postSpeak } from '@/services/api.ts';
import type { CalculateDoseResponse } from '@/types.ts';

export function useSpeechPlayback(result: CalculateDoseResponse, errorMessage: string) {
  const [isLoadingAudio, setIsLoadingAudio] = useState<boolean>(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState<boolean>(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const cachedAudioUrlRef = useRef<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  function cleanupAudio(): void {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current = null;
    }
    if (cachedAudioUrlRef.current) {
      URL.revokeObjectURL(cachedAudioUrlRef.current);
      cachedAudioUrlRef.current = null;
    }
  }

  useEffect(() => {
    cleanupAudio();
    setIsPlayingAudio(false);
    setAudioError(null);
  }, [result]);

  useEffect(() => {
    return () => {
      cleanupAudio();
    };
  }, []);

  /**
   * Stops currently playing speech audio, if any.
   */
  function stopPlayback(): void {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      setIsPlayingAudio(false);
    }
  }

  /**
   * Requests WAV audio from POST /api/speak using the server-signed speech envelope
   * and plays it in the browser, surfacing the exact backend reason on failure.
   */
  async function handlePlayAudio(): Promise<void> {
    if (isPlayingAudio) {
      stopPlayback();
      return;
    }

    setAudioError(null);

    try {
      let objectUrl = cachedAudioUrlRef.current;
      if (!objectUrl) {
        setIsLoadingAudio(true);
        const res = await postSpeak({ signedSpeech: result.signedSpeech });

        if (!res.ok) {
          const info = await readApiError(res, errorMessage);
          setIsPlayingAudio(false);
          setAudioError(info.error);
          return;
        }

        const contentType = (res.headers.get('content-type') ?? '').toLowerCase();
        if (!contentType.includes('audio/')) {
          setIsPlayingAudio(false);
          setAudioError(errorMessage);
          return;
        }

        const wavBlob = await res.blob();
        objectUrl = URL.createObjectURL(wavBlob);
        cachedAudioUrlRef.current = objectUrl;
      }

      if (audioRef.current) {
        audioRef.current.pause();
      }

      const player = new Audio(objectUrl);
      audioRef.current = player;
      player.onended = () => setIsPlayingAudio(false);
      player.onerror = () => {
        setIsPlayingAudio(false);
        setAudioError(errorMessage);
      };
      setIsPlayingAudio(true);
      await player.play();
    } catch {
      setIsPlayingAudio(false);
      setAudioError(getNetworkErrorMessage(errorMessage));
    } finally {
      setIsLoadingAudio(false);
    }
  }

  /**
   * Clears the inline audio playback error banner.
   */
  function dismissAudioError(): void {
    setAudioError(null);
  }

  return {
    isLoadingAudio,
    isPlayingAudio,
    audioError,
    handlePlayAudio,
    dismissAudioError,
  };
}
