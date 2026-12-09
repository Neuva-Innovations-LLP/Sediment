/**
 * services/support-badge-preference.ts
 *
 * Remembers, in expo-sqlite's key-value store, when Sediment was first
 * opened and when each support badge was last closed or tapped, so
 * engines/support-badge.ts can decide when it shows again.
 */

import Storage from 'expo-sqlite/kv-store';

import { shouldShowSupportBadge, type SupportBadgePlace } from '@/engines/support-badge';

const FIRST_SEEN_KEY = 'sediment.support.firstSeen';
const HIDDEN_KEY_PREFIX = 'sediment.support.hidden.';

/** A stored time in ms, or null if missing or unreadable. */
function readTimeSync(key: string): number | null {
  try {
    const stored = Storage.getItemSync(key);
    const value = stored === null ? Number.NaN : Number(stored);
    return Number.isFinite(value) ? value : null;
  } catch {
    return null;
  }
}

function saveTime(key: string, timeMs: number): void {
  Storage.setItemAsync(key, String(timeMs)).catch((caughtError: unknown) => console.warn('[support-badge] save failed:', caughtError));
}

/** True if the badge in `place` should show now. Records the first visit the first time it's asked. */
export function readShouldShowSupportBadgeSync(place: SupportBadgePlace, nowMs: number = Date.now()): boolean {
  let firstSeenMs = readTimeSync(FIRST_SEEN_KEY);
  if (firstSeenMs === null) {
    firstSeenMs = nowMs;
    saveTime(FIRST_SEEN_KEY, nowMs);
  }
  return shouldShowSupportBadge(place, nowMs, firstSeenMs, readTimeSync(HIDDEN_KEY_PREFIX + place));
}

/** Records that the badge in `place` was closed or tapped. Never throws. */
export function saveSupportBadgeHidden(place: SupportBadgePlace, nowMs: number = Date.now()): void {
  saveTime(HIDDEN_KEY_PREFIX + place, nowMs);
}
