/**
 * engines/pitch-detection.ts
 *
 * The tuner's ear: finds the pitch of a short stretch of microphone audio and
 * names the nearest note, with how many cents sharp or flat it is.
 *
 * Uses the YIN method (de Cheveigné & Kawahara, 2002): the difference between
 * the signal and a delayed copy of itself dips at the period of the note; the
 * first dip under a threshold, refined between samples, gives the frequency.
 * Audio is first halved in rate when it arrives at 44.1/48 kHz: the highest
 * note a tuner needs is far below that, and it makes the search four times
 * cheaper, which matters at ten readings a second.
 *
 * Pure, so it's unit-tested with generated tones.
 */

import { NOTE_NAMES } from '@/core/click-track';

/** Lowest pitch looked for (a little under a bass's low E, 41.2 Hz). */
export const MIN_PITCH_HZ = 38;
/** Highest pitch looked for (well above a guitar's top fret). */
export const MAX_PITCH_HZ = 1400;
/** Quieter than this (RMS) is treated as silence. */
export const SILENCE_RMS = 0.008;
/** YIN's dip threshold: lower is stricter. */
const YIN_THRESHOLD = 0.15;

/** A detected pitch. */
export interface PitchReading {
  frequencyHz: number;
  /** 0–1: how clearly periodic the sound was (1 = a pure tone). */
  clarity: number;
}

/** A frequency named as a note. */
export interface NoteReading {
  /** "A", "C♯"… */
  noteName: string;
  octave: number;
  /** −50 … +50: how far from the note, in hundredths of a semitone. */
  cents: number;
  /** MIDI note number (A4 = 69). */
  midiNote: number;
  /** The exact frequency of the named note. */
  targetHz: number;
}

/** Root-mean-square level of the samples. */
export function getRms(samples: Float32Array): number {
  let sum = 0;
  for (let index = 0; index < samples.length; index += 1) sum += samples[index] * samples[index];
  return samples.length > 0 ? Math.sqrt(sum / samples.length) : 0;
}

/** Halves the rate by averaging pairs (a gentle low-pass, then every second sample). */
function halveRate(samples: Float32Array): Float32Array {
  const output = new Float32Array(Math.floor(samples.length / 2));
  for (let index = 0; index < output.length; index += 1) output[index] = (samples[index * 2] + samples[index * 2 + 1]) / 2;
  return output;
}

/**
 * The pitch of `samples` (mono, −1…1), or null for silence or a sound with
 * no clear pitch (noise, a chord strummed hard). Needs at least two periods
 * of the lowest note: about 4096 samples at 48 kHz.
 */
export function detectPitch(samples: Float32Array, sampleRate: number): PitchReading | null {
  if (getRms(samples) < SILENCE_RMS) return null;
  let signal = samples;
  let rate = sampleRate;
  if (rate > 30000) {
    signal = halveRate(signal);
    rate /= 2;
  }

  const maxLag = Math.min(Math.floor(rate / MIN_PITCH_HZ), Math.floor(signal.length / 2));
  const minLag = Math.max(2, Math.floor(rate / MAX_PITCH_HZ));
  const windowLength = signal.length - maxLag;
  if (windowLength < maxLag / 2 || maxLag <= minLag) return null;

  // Difference function d(τ), then the cumulative mean normalised d'(τ).
  const normalized = new Float32Array(maxLag + 1);
  normalized[0] = 1;
  let runningSum = 0;
  for (let lag = 1; lag <= maxLag; lag += 1) {
    let difference = 0;
    for (let index = 0; index < windowLength; index += 1) {
      const delta = signal[index] - signal[index + lag];
      difference += delta * delta;
    }
    runningSum += difference;
    normalized[lag] = runningSum > 0 ? (difference * lag) / runningSum : 1;
  }

  // First dip under the threshold, followed down to its bottom.
  let bestLag = -1;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    if (normalized[lag] < YIN_THRESHOLD) {
      while (lag + 1 <= maxLag && normalized[lag + 1] < normalized[lag]) lag += 1;
      bestLag = lag;
      break;
    }
  }
  if (bestLag < 0) return null;

  // Parabolic interpolation between neighbouring lags for sub-sample accuracy.
  let refinedLag = bestLag;
  if (bestLag > 1 && bestLag < maxLag) {
    const before = normalized[bestLag - 1];
    const at = normalized[bestLag];
    const after = normalized[bestLag + 1];
    const curvature = before + after - 2 * at;
    if (curvature > 0) refinedLag = bestLag + (before - after) / (2 * curvature);
  }

  const frequencyHz = rate / refinedLag;
  if (frequencyHz < MIN_PITCH_HZ || frequencyHz > MAX_PITCH_HZ) return null;
  return { frequencyHz, clarity: Math.max(0, Math.min(1, 1 - normalized[bestLag])) };
}

/** Names the note nearest `frequencyHz` with A4 tuned to `concertPitchHz`. */
export function describePitch(frequencyHz: number, concertPitchHz: number = 440): NoteReading {
  const exactMidi = 69 + 12 * Math.log2(frequencyHz / concertPitchHz);
  const midiNote = Math.round(exactMidi);
  const noteIndex = ((midiNote % 12) + 12) % 12;
  return {
    noteName: NOTE_NAMES[noteIndex],
    octave: Math.floor(midiNote / 12) - 1,
    cents: Math.round((exactMidi - midiNote) * 100),
    midiNote,
    targetHz: concertPitchHz * Math.pow(2, (midiNote - 69) / 12),
  };
}

/** The median of a few recent readings, to steady the needle without lagging behind. */
export function getMedian(values: readonly number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((first, second) => first - second);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
}
