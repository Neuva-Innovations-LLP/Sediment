/**
 * engines/support-badge.ts
 *
 * When the small "Buy us a coffee" badge shows on the Library, Tools and the
 * player. It never shows on the first day, then once in a while: after it is
 * closed or tapped, a place stays quiet for its own number of days. The
 * places use different gaps so the badge doesn't turn up everywhere at once.
 * Pure, no React or storage (services/support-badge-preference.ts keeps the times).
 */

/** Where the badge can appear. */
export type SupportBadgePlace = 'library' | 'tools' | 'player';

const DAY_MS = 24 * 60 * 60 * 1000;

/** No badge until the app has been in use this long. */
export const SUPPORT_BADGE_FIRST_DELAY_MS = DAY_MS;

/** Quiet time after the badge was closed or tapped, per place. */
export const SUPPORT_BADGE_QUIET_MS: Record<SupportBadgePlace, number> = {
  library: 5 * DAY_MS,
  tools: 7 * DAY_MS,
  player: 9 * DAY_MS,
};

/**
 * True if the badge should show now.
 * firstSeenMs: when the app was first opened (or first checked for a badge).
 * lastHiddenMs: when the badge in this place was last closed or tapped, or null if never.
 */
export function shouldShowSupportBadge(place: SupportBadgePlace, nowMs: number, firstSeenMs: number, lastHiddenMs: number | null): boolean {
  if (nowMs - firstSeenMs < SUPPORT_BADGE_FIRST_DELAY_MS) return false;
  if (lastHiddenMs === null) return true;
  // A clock set backwards: wait out the quiet time from now instead.
  if (lastHiddenMs > nowMs) return false;
  return nowMs - lastHiddenMs >= SUPPORT_BADGE_QUIET_MS[place];
}
