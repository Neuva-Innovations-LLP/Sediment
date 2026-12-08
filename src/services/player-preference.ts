/**
 * services/player-preference.ts
 *
 * Small choices the player remembers between visits and launches, kept in
 * expo-sqlite's key-value store (read synchronously, so the player opens
 * already in the right state):
 * - whether a song's video plays behind the player. Off unless the user
 *   turns it on; turning it off stays off when the player is opened again.
 */

import Storage from 'expo-sqlite/kv-store';

/** Key in the key-value store: "1" when videos play behind the player. */
const VIDEO_BACKGROUND_KEY = 'sediment.player.videoBackground';

/** Kept in memory too, so reopening the player doesn't read storage again. */
let cachedIsVideoBackgroundOn: boolean | null = null;

/** True if the user turned the background video on. Off by default and when storage can't be read. */
export function readVideoBackgroundSync(): boolean {
  if (cachedIsVideoBackgroundOn !== null) return cachedIsVideoBackgroundOn;
  try {
    cachedIsVideoBackgroundOn = Storage.getItemSync(VIDEO_BACKGROUND_KEY) === '1';
  } catch {
    cachedIsVideoBackgroundOn = false;
  }
  return cachedIsVideoBackgroundOn;
}

/** Remembers the background video choice. Never throws. */
export function saveVideoBackground(isOn: boolean): void {
  cachedIsVideoBackgroundOn = isOn;
  Storage.setItemAsync(VIDEO_BACKGROUND_KEY, isOn ? '1' : '0').catch((caughtError: unknown) => console.warn('[player-preference] save failed:', caughtError));
}
