/**
 * core/musical-details.ts
 *
 * Key and tempo for an idea: the two details a songwriter reaches for when an
 * old hum comes back ("what key was I singing in?"). Pure functions only.
 *
 * Keys are stored as display strings like "A minor" or "F♯ major", so a
 * backup's db.json stays readable without the app.
 */

/** The twelve pitch classes, sharps written with ♯ (enharmonic flats are shown alongside in the picker). */
export const KEY_ROOTS = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'] as const;

/** A key's root note. */
export type KeyRoot = (typeof KEY_ROOTS)[number];

/** Major or minor. Modes beyond these two would clutter the picker for little gain. */
export type KeyQuality = 'major' | 'minor';

/** Slowest and fastest tempo the app accepts. Covers ballads to drum and bass. */
export const MIN_TEMPO_BPM = 30;
export const MAX_TEMPO_BPM = 300;

/** Tap tempo forgets taps older than this, so a pause starts a fresh count. */
export const TAP_TEMPO_RESET_MS = 2000;

/** Tap tempo averages at most this many recent intervals. */
const TAP_TEMPO_MAX_INTERVALS = 8;

/** Builds the stored key string, e.g. ("A", "minor") → "A minor". */
export function formatMusicalKey(keyRoot: KeyRoot, keyQuality: KeyQuality): string {
  return `${keyRoot} ${keyQuality}`;
}

/** Splits a stored key string back into root and quality, or null if it isn't one we wrote. */
export function parseMusicalKey(musicalKey: string | null): { keyRoot: KeyRoot; keyQuality: KeyQuality } | null {
  if (!musicalKey) return null;
  const [rootText, qualityText] = musicalKey.split(' ');
  const keyRoot = KEY_ROOTS.find((candidateRoot) => candidateRoot === rootText);
  if (!keyRoot || (qualityText !== 'major' && qualityText !== 'minor')) return null;
  return { keyRoot, keyQuality: qualityText };
}

/** Short form for lists: "A minor" → "Am", "F♯ major" → "F♯". */
export function formatShortKey(musicalKey: string): string {
  const parsedKey = parseMusicalKey(musicalKey);
  if (!parsedKey) return musicalKey;
  return parsedKey.keyQuality === 'minor' ? `${parsedKey.keyRoot}m` : parsedKey.keyRoot;
}

/** Rounds and clamps a tempo into the accepted range. */
export function clampTempoBpm(tempoBpm: number): number {
  return Math.min(MAX_TEMPO_BPM, Math.max(MIN_TEMPO_BPM, Math.round(tempoBpm)));
}

/**
 * One-line summary for rows and cards, e.g. "Am · 92 bpm". Empty string when neither is set.
 */
export function formatMusicalDetails(musicalKey: string | null, tempoBpm: number | null): string {
  const parts: string[] = [];
  if (musicalKey) parts.push(formatShortKey(musicalKey));
  if (tempoBpm !== null) parts.push(`${tempoBpm} bpm`);
  return parts.join(' · ');
}

/**
 * Adds a tap to a tap-tempo sequence. Taps older than TAP_TEMPO_RESET_MS before
 * this one are dropped, so stopping for two seconds starts over.
 * Returns the new tap list (oldest first).
 */
export function addTempoTap(tapTimesMs: readonly number[], tapAtMs: number): number[] {
  const lastTapAtMs = tapTimesMs[tapTimesMs.length - 1];
  if (lastTapAtMs === undefined || tapAtMs - lastTapAtMs > TAP_TEMPO_RESET_MS || tapAtMs <= lastTapAtMs) {
    return [tapAtMs];
  }
  return [...tapTimesMs, tapAtMs].slice(-(TAP_TEMPO_MAX_INTERVALS + 1));
}

/**
 * Tempo from a tap sequence: 60 000 ÷ the mean gap between taps.
 * Needs at least two taps; returns null before that.
 */
export function calculateTapTempoBpm(tapTimesMs: readonly number[]): number | null {
  if (tapTimesMs.length < 2) return null;
  const totalSpanMs = tapTimesMs[tapTimesMs.length - 1] - tapTimesMs[0];
  const meanIntervalMs = totalSpanMs / (tapTimesMs.length - 1);
  if (meanIntervalMs <= 0) return null;
  return clampTempoBpm(60000 / meanIntervalMs);
}
