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
 *
 * It also decides who is playing: one owner at a time. The music player
 * (react-native-audio-api, with its own lock-screen notification) and the
 * expo-audio players on idea pages pause each other through claimAudioFocus.
 */

import { setAudioModeAsync, type AudioMetadata, type AudioPlayer, type AudioPlaylist } from 'expo-audio';

/** An expo-audio player that can own expo-audio's lock-screen controls. */
type LockScreenOwner = AudioPlayer | AudioPlaylist;

/** Anything that plays and can be told to stop for someone else. */
export interface AudioFocusOwner {
  pause: () => void;
}

/** Sets the app-wide audio mode. Pass true only while the microphone is recording. */
export async function applyAudioModeAsync(isRecording: boolean = false): Promise<void> {
  await setAudioModeAsync({
    playsInSilentMode: true,
    allowsRecording: isRecording,
    shouldPlayInBackground: true,
    interruptionMode: 'doNotMix',
  });
}

/** Whoever claimed audio focus last. */
let currentOwner: AudioFocusOwner | null = null;

/** True for expo-audio players (they carry expo's lock-screen methods). */
function isLockScreenOwner(owner: AudioFocusOwner): owner is LockScreenOwner {
  return typeof (owner as Partial<LockScreenOwner>).clearLockScreenControls === 'function';
}

/**
 * Makes `owner` the one that plays: the previous owner is paused (and, for an
 * expo-audio player, its lock-screen controls are removed so only one set shows).
 */
export function claimAudioFocus(owner: AudioFocusOwner): void {
  if (currentOwner && currentOwner !== owner) {
    const previousOwner = currentOwner;
    try {
      previousOwner.pause();
      if (isLockScreenOwner(previousOwner) && !isLockScreenOwner(owner)) previousOwner.clearLockScreenControls();
    } catch {
      // The previous owner was already released.
    }
  }
  currentOwner = owner;
}

/** Forgets `owner` if it is the current one. */
export function releaseAudioFocus(owner: AudioFocusOwner): void {
  if (currentOwner === owner) currentOwner = null;
}

/**
 * Makes a player or playlist the owner of the lock-screen / notification controls.
 * Only one owner exists at a time; the newest call wins, and the previous owner
 * is paused, so starting a take on an idea's page pauses the music player and
 * the other way round. Wrapped because Expo Go lacks parts of the native media
 * session (there it plays without the controls).
 */
export function claimLockScreen(owner: LockScreenOwner, metadata: AudioMetadata, hasTrackButtons: boolean = false): void {
  claimAudioFocus(owner);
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
  releaseAudioFocus(owner);
  try {
    owner.clearLockScreenControls();
  } catch {
    // Already released, or not supported (Expo Go).
  }
}
