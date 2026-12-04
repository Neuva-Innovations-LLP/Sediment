/**
 * services/audio-probe.ts
 *
 * Opens an audio file with a short-lived, silent player to find out whether
 * the phone can decode it and how long it is. Used on import, so the user is
 * told right away about files that will never play, and so imported ideas get
 * a real duration.
 */

import { createAudioPlayer, type AudioStatus } from 'expo-audio';

/** Result of probing a file. */
export type AudioProbeResult =
  | { isPlayable: true; durationMs: number | null }
  | { isPlayable: false; errorMessage: string };

/** How long to wait for the player to load before giving up on reading the duration. */
const PROBE_TIMEOUT_MS = 8000;

/**
 * Loads `fileUri` without playing it.
 * - Loads with a duration → playable, with duration.
 * - Player reports an error → not playable.
 * - Still loading after the timeout → treated as playable with unknown duration
 *   (a slow phone must not cause a good file to be rejected).
 */
export function probeAudioFileAsync(fileUri: string): Promise<AudioProbeResult> {
  return new Promise((resolve) => {
    const probePlayer = createAudioPlayer({ uri: fileUri });
    let isSettled = false;

    const settle = (probeResult: AudioProbeResult) => {
      if (isSettled) return;
      isSettled = true;
      clearTimeout(timeoutHandle);
      statusSubscription.remove();
      // Free the native player straight away; probes must not pile up.
      probePlayer.remove();
      resolve(probeResult);
    };

    const handleStatus = (status: AudioStatus) => {
      if (status.error) {
        settle({ isPlayable: false, errorMessage: status.error });
      } else if (status.isLoaded && status.duration > 0) {
        settle({ isPlayable: true, durationMs: Math.round(status.duration * 1000) });
      }
    };

    const statusSubscription = probePlayer.addListener('playbackStatusUpdate', handleStatus);
    const timeoutHandle = setTimeout(() => settle({ isPlayable: true, durationMs: null }), PROBE_TIMEOUT_MS);

    // The player may already be loaded by the time the listener is attached.
    if (probePlayer.isLoaded && probePlayer.duration > 0) {
      settle({ isPlayable: true, durationMs: Math.round(probePlayer.duration * 1000) });
    }
  });
}
