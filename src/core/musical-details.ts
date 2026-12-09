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

/** Moves a stored key by semitones: ("A minor", 2) → "B minor". Unrecognised keys stay as they are. */
export function transposeMusicalKey(musicalKey: string | null, semitones: number): string | null {
  const parsedKey = parseMusicalKey(musicalKey);
  if (!parsedKey || semitones === 0) return musicalKey;
  const rootIndex = KEY_ROOTS.indexOf(parsedKey.keyRoot);
  const shiftedRoot = KEY_ROOTS[(((rootIndex + Math.round(semitones)) % 12) + 12) % 12];
  return formatMusicalKey(shiftedRoot, parsedKey.keyQuality);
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

/** Letter names (with sharps or flats as ASCII) mapped to the stored roots. */
const TAGGED_ROOT_NAMES: Record<string, KeyRoot> = {
  C: 'C', 'B#': 'C', 'C#': 'C♯', DB: 'C♯', D: 'D', 'D#': 'E♭', EB: 'E♭', E: 'E', FB: 'E',
  F: 'F', 'E#': 'F', 'F#': 'F♯', GB: 'F♯', G: 'G', 'G#': 'A♭', AB: 'A♭', A: 'A', 'A#': 'B♭', BB: 'B♭', B: 'B', CB: 'B',
};

/** Camelot wheel numbers 1–12: the major key ("B") and minor key ("A") at each position. */
const CAMELOT_MAJOR_ROOTS: readonly KeyRoot[] = ['B', 'F♯', 'C♯', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E'];
const CAMELOT_MINOR_ROOTS: readonly KeyRoot[] = ['A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯'];

/**
 * Reads a key written by other software (an ID3 TKEY frame, a Vorbis KEY
 * comment, a DJ app) into the stored form, e.g. "Am" → "A minor",
 * "F#" → "F♯ major", "Bbmin" → "B♭ minor", Camelot "8A" → "A minor".
 * Returns null for anything it doesn't recognise (and for "o", meaning off-key).
 */
export function parseTaggedKey(taggedKey: string | null | undefined): string | null {
  if (!taggedKey) return null;
  const text = taggedKey.trim().replace(/♯/g, '#').replace(/♭/g, 'b');

  const camelotMatch = /^(1[0-2]|[1-9])\s*([AB])$/i.exec(text);
  if (camelotMatch) {
    const position = Number(camelotMatch[1]) - 1;
    const isMinor = camelotMatch[2].toUpperCase() === 'A';
    return formatMusicalKey(isMinor ? CAMELOT_MINOR_ROOTS[position] : CAMELOT_MAJOR_ROOTS[position], isMinor ? 'minor' : 'major');
  }

  const noteMatch = /^([A-Ga-g])\s*([#b]?)\s*(.*)$/.exec(text);
  if (!noteMatch) return null;
  const keyRoot = TAGGED_ROOT_NAMES[`${noteMatch[1].toUpperCase()}${noteMatch[2] === 'b' ? 'B' : noteMatch[2]}`];
  if (!keyRoot) return null;
  const qualityText = noteMatch[3].trim().toLowerCase();
  if (qualityText === '' || qualityText === 'maj' || qualityText === 'major' || qualityText === 'dur') {
    return formatMusicalKey(keyRoot, 'major');
  }
  if (qualityText === 'm' || qualityText === 'min' || qualityText === 'minor' || qualityText === 'moll') {
    return formatMusicalKey(keyRoot, 'minor');
  }
  return null;
}

/**
 * The stored key in the form audio tags use (ID3 TKEY allows only ASCII):
 * "A minor" → "Am", "F♯ major" → "F#", "B♭ minor" → "Bbm". The reverse of
 * parseTaggedKey. Null for a key it doesn't recognise.
 */
export function formatTaggedKey(musicalKey: string | null): string | null {
  const parsedKey = parseMusicalKey(musicalKey);
  if (!parsedKey) return null;
  const asciiRoot = parsedKey.keyRoot.replace('♯', '#').replace('♭', 'b');
  return parsedKey.keyQuality === 'minor' ? `${asciiRoot}m` : asciiRoot;
}
