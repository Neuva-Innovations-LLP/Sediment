/**
 * engines/chord-theory.ts
 *
 * Music theory for the Chords & keys and Transpose tools:
 * - the seven chords of any major or minor key, with their numerals,
 * - well-known progressions in that key,
 * - capo positions: which chord shapes to play for a key,
 * - transposing chord symbols and whole chord sheets (chords over lyrics,
 *   or [bracketed] inline chords),
 * - a soft keyboard-like sound for hearing chords and progressions.
 *
 * Spelling follows the app's key names (C, C♯, D, E♭, E, F, F♯, G, A♭, A,
 * B♭, B). Pure, so it's unit-tested.
 */

import { KEY_ROOTS, type KeyQuality, type KeyRoot } from '@/core/musical-details';

/** Triad types used. */
export type ChordQuality = 'major' | 'minor' | 'diminished';

/** One chord of a key. */
export interface DiatonicChord {
  /** Roman numeral: "I", "ii", "vii°"… */
  numeral: string;
  /** Chord symbol: "C", "Dm", "B°". */
  name: string;
  /** Index into KEY_ROOTS. */
  rootIndex: number;
  quality: ChordQuality;
  /** The three notes, e.g. ["D", "F", "A"]. */
  notes: string[];
}

/** Semitones above the key's root of each scale degree. */
const MAJOR_SCALE = [0, 2, 4, 5, 7, 9, 11];
const MINOR_SCALE = [0, 2, 3, 5, 7, 8, 10];
const MAJOR_QUALITIES: ChordQuality[] = ['major', 'minor', 'minor', 'major', 'major', 'minor', 'diminished'];
const MINOR_QUALITIES: ChordQuality[] = ['minor', 'diminished', 'major', 'minor', 'minor', 'major', 'major'];
const NUMERALS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII'];

/** Semitones of the third and fifth above the root. */
const TRIAD_INTERVALS: Record<ChordQuality, [number, number]> = { major: [4, 7], minor: [3, 7], diminished: [3, 6] };

/** Suffix after the root in a chord symbol. */
const QUALITY_SUFFIX: Record<ChordQuality, string> = { major: '', minor: 'm', diminished: '°' };

/** Wraps a semitone number into 0–11. */
function wrap(semitones: number): number {
  return ((Math.round(semitones) % 12) + 12) % 12;
}

/** A chord symbol for a root index and quality: (2, "minor") → "Dm". */
export function getChordName(rootIndex: number, quality: ChordQuality): string {
  return `${KEY_ROOTS[wrap(rootIndex)]}${QUALITY_SUFFIX[quality]}`;
}

/** The notes of a triad. */
export function getTriadNotes(rootIndex: number, quality: ChordQuality): string[] {
  const [third, fifth] = TRIAD_INTERVALS[quality];
  return [KEY_ROOTS[wrap(rootIndex)], KEY_ROOTS[wrap(rootIndex + third)], KEY_ROOTS[wrap(rootIndex + fifth)]];
}

/** The seven chords of a key, in scale order. Minor keys use the natural minor scale. */
export function getDiatonicChords(keyRoot: KeyRoot, keyQuality: KeyQuality): DiatonicChord[] {
  const rootIndex = KEY_ROOTS.indexOf(keyRoot);
  const scale = keyQuality === 'major' ? MAJOR_SCALE : MINOR_SCALE;
  const qualities = keyQuality === 'major' ? MAJOR_QUALITIES : MINOR_QUALITIES;
  return scale.map((offset, degree) => {
    const quality = qualities[degree];
    const numeral = quality === 'major' ? NUMERALS[degree] : NUMERALS[degree].toLowerCase();
    const chordRoot = wrap(rootIndex + offset);
    return {
      numeral: quality === 'diminished' ? `${numeral}°` : numeral,
      name: getChordName(chordRoot, quality),
      rootIndex: chordRoot,
      quality,
      notes: getTriadNotes(chordRoot, quality),
    };
  });
}

/** A progression, as scale degrees (0 = the key's own chord). */
export interface Progression {
  name: string;
  /** Where it's heard. */
  description: string;
  degrees: number[];
}

/** Progressions for major keys. */
export const MAJOR_PROGRESSIONS: Progression[] = [
  { name: 'I–V–vi–IV', description: 'The pop progression: countless hits', degrees: [0, 4, 5, 3] },
  { name: 'I–vi–IV–V', description: '50s doo-wop, ballads', degrees: [0, 5, 3, 4] },
  { name: 'vi–IV–I–V', description: 'Same chords, sadder start', degrees: [5, 3, 0, 4] },
  { name: 'I–IV–V–IV', description: 'Rock, folk, three-chord songs', degrees: [0, 3, 4, 3] },
  { name: 'ii–V–I', description: 'Jazz and soul cadence', degrees: [1, 4, 0, 0] },
  { name: 'I–V–vi–iii–IV–I–IV–V', description: 'Pachelbel’s canon', degrees: [0, 4, 5, 2, 3, 0, 3, 4] },
];

/** Progressions for minor keys. */
export const MINOR_PROGRESSIONS: Progression[] = [
  { name: 'i–VI–III–VII', description: 'Epic, anthemic', degrees: [0, 5, 2, 6] },
  { name: 'i–VII–VI–VII', description: 'Rock, flamenco feel', degrees: [0, 6, 5, 6] },
  { name: 'i–iv–v–i', description: 'Plain minor cadence', degrees: [0, 3, 4, 0] },
  { name: 'i–VI–VII–i', description: 'Driving, cinematic', degrees: [0, 5, 6, 0] },
  { name: 'i–iv–VII–III', description: 'Circle of fifths, ballads', degrees: [0, 3, 6, 2] },
];

/** The progressions for a key quality, with their chords filled in. */
export function getProgressions(keyRoot: KeyRoot, keyQuality: KeyQuality): { progression: Progression; chords: DiatonicChord[] }[] {
  const chords = getDiatonicChords(keyRoot, keyQuality);
  const progressions = keyQuality === 'major' ? MAJOR_PROGRESSIONS : MINOR_PROGRESSIONS;
  return progressions.map((progression) => ({ progression, chords: progression.degrees.map((degree) => chords[degree]) }));
}

/** Keys whose chords are easy open shapes on guitar. */
const EASY_SHAPE_KEYS = new Set(['C major', 'G major', 'D major', 'A major', 'E major', 'A minor', 'E minor', 'D minor']);

/** One capo position for a key. */
export interface CapoOption {
  capo: number;
  /** The key of the shapes played, e.g. "G major". */
  shapeKey: string;
  /** True when those shapes are easy open chords. */
  isEasy: boolean;
}

/** Capo 0–7: which key's shapes sound in `keyRoot keyQuality`. */
export function getCapoOptions(keyRoot: KeyRoot, keyQuality: KeyQuality): CapoOption[] {
  const rootIndex = KEY_ROOTS.indexOf(keyRoot);
  return Array.from({ length: 8 }, (_, capo) => {
    const shapeKey = `${KEY_ROOTS[wrap(rootIndex - capo)]} ${keyQuality}`;
    return { capo, shapeKey, isEasy: EASY_SHAPE_KEYS.has(shapeKey) };
  });
}

// ---------------------------------------------------------------------------
// Transposing
// ---------------------------------------------------------------------------

/** Letter names, with sharps and flats in any of the usual spellings, to semitones. */
const ROOT_SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** A chord symbol: root, accidental, then a quality/extension, then an optional bass note. */
const CHORD_PATTERN = /^([A-G])([#♯b♭]?)((?:maj|min|m|dim|aug|sus|add|M|°|ø|\+|-)?[0-9]{0,2}(?:(?:maj|add|sus|b|#|♭|♯|\+|-)?[0-9]{1,2})*(?:\([^)]*\))?)(?:\/([A-G])([#♯b♭]?))?$/;

/** Semitone of a root letter plus accidental. */
function getRootSemitone(letter: string, accidental: string): number {
  const shift = accidental === '#' || accidental === '♯' ? 1 : accidental === 'b' || accidental === '♭' ? -1 : 0;
  return wrap(ROOT_SEMITONES[letter] + shift);
}

/** True if `token` reads as a chord symbol ("Am7", "F#/C#", "Bbsus4"). */
export function isChordSymbol(token: string): boolean {
  return CHORD_PATTERN.test(token);
}

/** Note names used when writing a transposed chord: ASCII sharps/flats as typed sheets use. */
const SHARP_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FLAT_NAMES = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
/** The usual spelling per semitone when no preference is given: C# F# G# but Eb Ab Bb. */
const COMMON_NAMES = ['C', 'C#', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];

/** How to spell accidentals in transposed chords. */
export type Spelling = 'common' | 'sharps' | 'flats';

function spell(semitone: number, spelling: Spelling): string {
  const names = spelling === 'sharps' ? SHARP_NAMES : spelling === 'flats' ? FLAT_NAMES : COMMON_NAMES;
  return names[wrap(semitone)];
}

/** Moves one chord symbol by `semitones`. Text that isn't a chord is returned unchanged. */
export function transposeChordSymbol(symbol: string, semitones: number, spelling: Spelling = 'common'): string {
  const match = CHORD_PATTERN.exec(symbol);
  if (!match) return symbol;
  const [, letter, accidental, rest, bassLetter, bassAccidental] = match;
  const root = spell(getRootSemitone(letter, accidental) + semitones, spelling);
  const bass = bassLetter ? `/${spell(getRootSemitone(bassLetter, bassAccidental ?? '') + semitones, spelling)}` : '';
  return `${root}${rest}${bass}`;
}

/** True when every word of the line is a chord (a chord line above lyrics). Lines with no words are not. */
export function isChordLine(line: string): boolean {
  const tokens = line.trim().split(/\s+/).filter(Boolean);
  return tokens.length > 0 && tokens.every((token) => isChordSymbol(token) || token === '|' || token === '-' || token === '/');
}

/**
 * Transposes a chord sheet. Chord lines (every word a chord) are moved and
 * kept lined up over the lyrics as closely as possible; [bracketed] chords are
 * moved anywhere in the text; lyrics are left alone.
 */
export function transposeChordSheet(text: string, semitones: number, spelling: Spelling = 'common'): string {
  return text
    .split('\n')
    .map((line) => {
      const withBrackets = line.replace(/\[([^\]\s]+)\]/g, (whole, inner: string) => (isChordSymbol(inner) ? `[${transposeChordSymbol(inner, semitones, spelling)}]` : whole));
      if (!isChordLine(withBrackets)) return withBrackets;
      // Rebuild the line chord by chord, keeping each chord at its column where there is room.
      let output = '';
      for (const match of withBrackets.matchAll(/\S+/g)) {
        const column = match.index ?? 0;
        const chord = isChordSymbol(match[0]) ? transposeChordSymbol(match[0], semitones, spelling) : match[0];
        const gap = Math.max(output.length === 0 ? 0 : 1, column - output.length);
        output += ' '.repeat(gap) + chord;
      }
      return output;
    })
    .join('\n');
}

/** Guesses the key of a chord sheet from its first chord (most songs start on the key's chord). Null if none. */
export function guessSheetKey(text: string): string | null {
  for (const line of text.split('\n')) {
    const bracket = /\[([^\]\s]+)\]/.exec(line);
    const candidate = bracket && isChordSymbol(bracket[1]) ? bracket[1] : isChordLine(line) ? line.trim().split(/\s+/)[0] : null;
    if (!candidate) continue;
    const match = CHORD_PATTERN.exec(candidate);
    if (!match) continue;
    const isMinor = /^(m(?!aj)|min|-)/.test(match[3]);
    return `${KEY_ROOTS[getRootSemitone(match[1], match[2])]} ${isMinor ? 'minor' : 'major'}`;
  }
  return null;
}

// ---------------------------------------------------------------------------
// Sound
// ---------------------------------------------------------------------------

/** Sample rate of the generated chord sounds. */
export const CHORD_SAMPLE_RATE = 22050;

/** Frequencies of a triad voiced around middle C (root in octave 3, A4 = 440). */
export function getChordFrequencies(rootIndex: number, quality: ChordQuality, concertPitchHz: number = 440): number[] {
  const [third, fifth] = TRIAD_INTERVALS[quality];
  // MIDI 48 = C3; roots above F♯ drop an octave so every chord sits in the same range.
  const rootMidi = 48 + wrap(rootIndex) - (wrap(rootIndex) > 6 ? 12 : 0);
  const midiNotes = [rootMidi - 12, rootMidi, rootMidi + third, rootMidi + fifth, rootMidi + 12];
  return midiNotes.map((midiNote) => concertPitchHz * Math.pow(2, (midiNote - 69) / 12));
}

/**
 * One bar per chord at `bpm` (4 beats), each struck like a soft electric
 * piano and fading, as one mono buffer that loops cleanly (every chord fades
 * out before the next starts).
 */
export function buildProgressionSamples(chords: readonly { rootIndex: number; quality: ChordQuality }[], bpm: number): Float32Array {
  const barLength = Math.round(((60 / bpm) * 4 * CHORD_SAMPLE_RATE));
  const samples = new Float32Array(barLength * Math.max(1, chords.length));
  const attack = Math.round(0.008 * CHORD_SAMPLE_RATE);
  const release = Math.round(0.06 * CHORD_SAMPLE_RATE);
  chords.forEach((chord, chordIndex) => {
    const start = chordIndex * barLength;
    const frequencies = getChordFrequencies(chord.rootIndex, chord.quality);
    for (let index = 0; index < barLength; index += 1) {
      const seconds = index / CHORD_SAMPLE_RATE;
      let value = 0;
      frequencies.forEach((frequency, noteIndex) => {
        const phase = 2 * Math.PI * frequency * seconds;
        // Fundamental plus a little of the 2nd and 3rd harmonics; the bass note a touch softer.
        const weight = noteIndex === 0 ? 0.7 : 1;
        value += weight * (Math.sin(phase) + 0.25 * Math.sin(2 * phase) * Math.exp(-seconds * 3) + 0.08 * Math.sin(3 * phase));
      });
      const decay = Math.exp(-seconds * 1.1);
      const fadeIn = Math.min(1, index / attack);
      const fadeOut = Math.min(1, (barLength - index) / release);
      samples[start + index] = (value / frequencies.length) * 0.55 * decay * fadeIn * fadeOut;
    }
  });
  return samples;
}
