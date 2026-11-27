/**
 * Fetches, caches and plays the spoken guidance for a result. Cached audio is
 * dropped when the result changes.
 */

import { useEffect, useRef, useState } from 'react';
import { postSpeak } from '../services/api.ts';
import type { CalculateDoseResponse } from '../types.ts';

export function useSpeechPlayback(result: CalculateDoseResponse, errorMessage: string) {
  const [isLoadingAudio, setIsLoadingAudio] = useState<boolean>(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState<boolean>(false);
  const [audioError, setAudioError] = useState<string | null>(null);
  const [cachedAudioUrl, setCachedAudioUrl] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    setCachedAudioUrl(null);
    setIsPlayingAudio(false);
    setAudioError(null);
  }, [result]);

  useEffect(() => {
    // Cleanup any playing audio and object URL when audio changes or component unmounts
    return () => {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      if (cachedAudioUrl) {
        URL.revokeObjectURL(cachedAudioUrl);
      }
    };
  }, [cachedAudioUrl]);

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
   * and plays it in the browser.
   */
  async function handlePlayAudio(): Promise<void> {
    if (isPlayingAudio) {
      stopPlayback();
      return;
    }

    setAudioError(null);

    try {
      let objectUrl = cachedAudioUrl;
      if (!objectUrl) {
        setIsLoadingAudio(true);
        const res = await postSpeak({ signedSpeech: result.signedSpeech });

        if (!res.ok) {
          throw new Error(`TTS returned ${res.status}`);
        }

        const wavBlob = await res.blob();
        objectUrl = URL.createObjectURL(wavBlob);
        setCachedAudioUrl(objectUrl);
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
      setAudioError(errorMessage);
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
