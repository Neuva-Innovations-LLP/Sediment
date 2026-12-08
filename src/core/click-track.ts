/**
 * core/click-track.ts
 *
 * Generated sounds for the Tools tab and the practice panel, as WAV bytes:
 * - a metronome: exactly one bar of clicks, which the player then loops.
 *   Looping a sample-accurate bar keeps perfect time, where a JavaScript timer
 *   firing a click every beat would drift and stutter.
 * - a reference tone: a sine wave at a note's pitch, cut to a whole number of
 *   cycles so it loops without a click.
 * Pure (bytes in memory), so it's unit-tested.
 * Tempo limits, rounding and tap tempo live in core/musical-details.ts, one
 * set of rules for every tempo control in the app.
 */

import { clampTempoBpm, KEY_ROOTS, MAX_TEMPO_BPM, MIN_TEMPO_BPM } from '@/core/musical-details';

/** Sample rate of the generated click track. Plenty for a click. */
export const CLICK_SAMPLE_RATE = 22050;

/** Tempo limits the metronome accepts (the same as everywhere else). */
export const METRONOME_MIN_BPM = MIN_TEMPO_BPM;
export const METRONOME_MAX_BPM = MAX_TEMPO_BPM;

/** Click length and pitches: the first beat of the bar is higher, so you hear where "one" is. */
const CLICK_DURATION_SECONDS = 0.035;
const ACCENT_FREQUENCY_HZ = 1760;
const BEAT_FREQUENCY_HZ = 1175;

/** Samples per beat at a tempo (whole samples, so the loop length is exact). */
export function getSamplesPerBeat(bpm: number, sampleRate: number = CLICK_SAMPLE_RATE): number {
  return Math.round((60 / clampTempoBpm(bpm)) * sampleRate);
}

/**
 * One bar of clicks as a 16-bit mono WAV file.
 * @param beatsPerBar 1 to 12; with 1 every click sounds the same.
 */
export function buildClickTrackWav(bpm: number, beatsPerBar: number, sampleRate: number = CLICK_SAMPLE_RATE): Uint8Array {
  const safeBeats = Math.min(12, Math.max(1, Math.round(beatsPerBar)));
  const samplesPerBeat = getSamplesPerBeat(bpm, sampleRate);
  const sampleCount = samplesPerBeat * safeBeats;
  const clickSampleCount = Math.min(samplesPerBeat, Math.round(CLICK_DURATION_SECONDS * sampleRate));

  const headerSize = 44;
  const dataSize = sampleCount * 2;
  const bytes = new Uint8Array(headerSize + dataSize);
  const view = new DataView(bytes.buffer);
  writeWavHeader(view, dataSize, sampleRate);

  for (let beatIndex = 0; beatIndex < safeBeats; beatIndex += 1) {
    const isAccent = beatIndex === 0 && safeBeats > 1;
    const frequencyHz = isAccent ? ACCENT_FREQUENCY_HZ : BEAT_FREQUENCY_HZ;
    const amplitude = isAccent ? 0.9 : 0.6;
    const beatStart = beatIndex * samplesPerBeat;
    for (let sampleIndex = 0; sampleIndex < clickSampleCount; sampleIndex += 1) {
      const timeSeconds = sampleIndex / sampleRate;
      // A sine burst with a fast exponential decay sounds like a woodblock tick.
      const envelope = Math.exp((-timeSeconds / CLICK_DURATION_SECONDS) * 5);
      const value = Math.sin(2 * Math.PI * frequencyHz * timeSeconds) * envelope * amplitude;
      view.setInt16(headerSize + (beatStart + sampleIndex) * 2, Math.round(value * 32767), true);
    }
  }
  return bytes;
}

/** Writes a standard 44-byte PCM WAV header (16-bit mono). */
function writeWavHeader(view: DataView, dataSize: number, sampleRate: number): void {
  const writeText = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) view.setUint8(offset + index, text.charCodeAt(index));
  };
  writeText(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeText(36, 'data');
  view.setUint32(40, dataSize, true);
}

/** Italian tempo markings, by the lowest BPM each starts at. */
const TEMPO_MARKINGS: { minBpm: number; name: string }[] = [
  { minBpm: 0, name: 'Largo' },
  { minBpm: 60, name: 'Larghetto' },
  { minBpm: 66, name: 'Adagio' },
  { minBpm: 76, name: 'Andante' },
  { minBpm: 108, name: 'Moderato' },
  { minBpm: 120, name: 'Allegro' },
  { minBpm: 168, name: 'Presto' },
  { minBpm: 200, name: 'Prestissimo' },
];

/** The traditional name for a tempo, e.g. 120 → "Allegro". */
export function getTempoMarking(bpm: number): string {
  let marking = TEMPO_MARKINGS[0].name;
  for (const candidate of TEMPO_MARKINGS) if (bpm >= candidate.minBpm) marking = candidate.name;
  return marking;
}

/** Note names from C, for the reference tone: the same spelling as key names. */
export const NOTE_NAMES = KEY_ROOTS;

/** Frequency of a note in octave 4 (index into NOTE_NAMES), tuned to A4 = `concertPitchHz`. */
export function getNoteFrequencyHz(noteIndex: number, concertPitchHz: number = 440): number {
  return concertPitchHz * Math.pow(2, (noteIndex - 9) / 12);
}

/**
 * About a second of sine wave at `frequencyHz`, as a 16-bit mono WAV that
 * loops seamlessly: the length is a whole number of cycles, and the frequency
 * is nudged (by far less than a cent) so that it is a whole number of samples too.
 */
export function buildToneWav(frequencyHz: number, sampleRate: number = 44100): Uint8Array {
  const cycleCount = Math.max(1, Math.round(frequencyHz));
  const sampleCount = Math.round((cycleCount * sampleRate) / frequencyHz);
  const exactFrequencyHz = (cycleCount * sampleRate) / sampleCount;

  const headerSize = 44;
  const bytes = new Uint8Array(headerSize + sampleCount * 2);
  const view = new DataView(bytes.buffer);
  writeWavHeader(view, sampleCount * 2, sampleRate);
  for (let sampleIndex = 0; sampleIndex < sampleCount; sampleIndex += 1) {
    const value = Math.sin((2 * Math.PI * exactFrequencyHz * sampleIndex) / sampleRate) * 0.5;
    view.setInt16(headerSize + sampleIndex * 2, Math.round(value * 32767), true);
  }
  return bytes;
}

/** One note length at a tempo, in milliseconds: straight, dotted and triplet. */
export interface NoteDuration {
  /** "1/4", "1/8"… */
  name: string;
  straightMs: number;
  dottedMs: number;
  tripletMs: number;
}

/** Note lengths from a whole note to a 1/32, for setting delay and reverb times. */
const NOTE_FRACTIONS: { name: string; beats: number }[] = [
  { name: '1/1', beats: 4 },
  { name: '1/2', beats: 2 },
  { name: '1/4', beats: 1 },
  { name: '1/8', beats: 0.5 },
  { name: '1/16', beats: 0.25 },
  { name: '1/32', beats: 0.125 },
];

/** Every note length at `bpm` (a quarter note is one beat), rounded to 0.1 ms. */
export function getNoteDurations(bpm: number): NoteDuration[] {
  const beatMs = 60000 / clampTempoBpm(bpm);
  const round = (milliseconds: number) => Math.round(milliseconds * 10) / 10;
  return NOTE_FRACTIONS.map(({ name, beats }) => ({
    name,
    straightMs: round(beatMs * beats),
    dottedMs: round(beatMs * beats * 1.5),
    tripletMs: round((beatMs * beats * 2) / 3),
  }));
}
