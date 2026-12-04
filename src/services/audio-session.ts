/**
 * services/audio-session.ts
 *
 * The ONE place that sets the phone's audio mode.
 *
 * Why: expo-audio's audio mode is global and every setAudioModeAsync call
 * replaces all of it. Omitting `shouldPlayInBackground` silently turns
 * background playback off. Before this file existed, three screens set the
 * mode on their own and background playback stopped working (DEVLOG 013).
 *
 * The app's mode is always:
 * - plays with the silent switch on
 * - keeps playing in the background (paired with lock-screen controls, which
 *   Android needs to keep a background player alive; see claimLockScreen)
 * - exclusive audio focus ('doNotMix'), which lock-screen controls require
 * Only `allowsRecording` changes, while the capture screen records.
 */

import { setAudioModeAsync, type AudioMetadata, type AudioPlayer, type AudioPlaylist } from 'expo-audio';

/** Anything that can own the lock-screen controls. */
type LockScreenOwner = AudioPlayer | AudioPlaylist;

/** Sets the app-wide audio mode. Pass true only while the microphone is recording. */
export async function applyAudioModeAsync(isRecording: boolean = false): Promise<void> {
  await setAudioModeAsync({
    playsInSilentMode: true,
    allowsRecording: isRecording,
    shouldPlayInBackground: true,
    interruptionMode: 'doNotMix',
  });
}

/** Whoever claimed the lock screen last. */
let currentOwner: LockScreenOwner | null = null;

/**
 * Makes a player or playlist the owner of the lock-screen / notification controls.
 * Only one owner exists at a time; the newest call wins, and the previous owner
 * is paused, so starting a take on an idea's page pauses the music player and
 * the other way round. Wrapped because Expo Go lacks parts of the native media
 * session (there it plays without the controls).
 */
export function claimLockScreen(owner: LockScreenOwner, metadata: AudioMetadata, hasTrackButtons: boolean = false): void {
  if (currentOwner && currentOwner !== owner) {
    try {
      currentOwner.pause();
    } catch {
      // The previous owner was already released.
    }
  }
  currentOwner = owner;
  try {
    owner.setActiveForLockScreen(true, metadata, {
      showNextTrack: hasTrackButtons,
      showPreviousTrack: hasTrackButtons,
      showSeekForward: !hasTrackButtons,
      showSeekBackward: !hasTrackButtons,
      seekForwardIntervalSeconds: 10,
      seekBackwardIntervalSeconds: 10,
    });
  } catch (caughtError) {
    console.warn('[audio-session] lock-screen controls unavailable:', caughtError);
  }
}

/** Updates the title shown on the lock screen. See claimLockScreen. */
export function updateLockScreen(owner: LockScreenOwner, metadata: AudioMetadata): void {
  try {
    owner.updateLockScreenMetadata(metadata);
  } catch (caughtError) {
    console.warn('[audio-session] lock-screen update failed:', caughtError);
  }
}

/** Removes an owner from the lock screen, if it is the current one. */
export function releaseLockScreen(owner: LockScreenOwner): void {
  if (currentOwner === owner) currentOwner = null;
  try {
    owner.clearLockScreenControls();
  } catch {
    // Already released, or not supported (Expo Go).
  }
}
