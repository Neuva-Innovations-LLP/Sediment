/**
 * engines/equalizer.ts
 *
 * The five-band equaliser set in Settings: bands, presets, and the filter
 * maths. Pure, so it's unit-tested.
 *
 * The bands are a low shelf, three peaks and a high shelf, the same filter
 * types and formulas the native audio engine uses (Web Audio's
 * BiquadFilterNode, from the RBJ "Audio EQ Cookbook"). So the curve drawn in
 * Settings is the sound you get when a version is saved with the equaliser.
 */

/** Filter type of one band (names as Web Audio uses them). */
export type EqualizerBandType = 'lowshelf' | 'peaking' | 'highshelf';

/** One band. */
export interface EqualizerBand {
  type: EqualizerBandType;
  frequencyHz: number;
  /** Short label under the slider. */
  label: string;
}

/** The five bands, low to high. */
export const EQUALIZER_BANDS: readonly EqualizerBand[] = [
  { type: 'lowshelf', frequencyHz: 80, label: 'Bass' },
  { type: 'peaking', frequencyHz: 250, label: 'Low mid' },
  { type: 'peaking', frequencyHz: 1000, label: 'Mid' },
  { type: 'peaking', frequencyHz: 3500, label: 'Presence' },
  { type: 'highshelf', frequencyHz: 10000, label: 'Air' },
];

/** Width of the peaking bands (about an octave and a half). */
export const PEAKING_Q = 0.9;

/** Largest boost or cut, in dB. */
export const MAX_EQUALIZER_GAIN_DB = 12;

/** Slider step, in dB. */
export const EQUALIZER_STEP_DB = 1;

/** What Settings stores. */
export interface EqualizerSettings {
  isEnabled: boolean;
  /** One gain per band, in dB. */
  gainsDb: number[];
}

/** A named starting point. */
export interface EqualizerPreset {
  id: string;
  name: string;
  gainsDb: readonly number[];
}

/** Presets, in the order Settings shows them. */
export const EQUALIZER_PRESETS: readonly EqualizerPreset[] = [
  { id: 'flat', name: 'Flat', gainsDb: [0, 0, 0, 0, 0] },
  { id: 'bass', name: 'More bass', gainsDb: [6, 3, 0, 0, 0] },
  { id: 'vocal', name: 'Vocals', gainsDb: [-2, -1, 2, 4, 1] },
  { id: 'bright', name: 'Bright', gainsDb: [0, 0, 0, 3, 5] },
  { id: 'warm', name: 'Warm', gainsDb: [3, 2, 0, -2, -4] },
  { id: 'phone', name: 'Small speaker', gainsDb: [-6, -2, 2, 3, 1] },
];

/** Off and flat: first launch. */
export const DEFAULT_EQUALIZER: EqualizerSettings = { isEnabled: false, gainsDb: [0, 0, 0, 0, 0] };

/** Rounds to the slider step and keeps a gain inside the allowed range. */
export function clampGainDb(gainDb: number): number {
  if (!Number.isFinite(gainDb)) return 0;
  const stepped = Math.round(gainDb / EQUALIZER_STEP_DB) * EQUALIZER_STEP_DB;
  return Math.min(Math.max(stepped, -MAX_EQUALIZER_GAIN_DB), MAX_EQUALIZER_GAIN_DB) || 0;
}

/** Reads a stored value of any shape into valid settings (bad or missing parts become the default). */
export function normalizeEqualizer(stored: unknown): EqualizerSettings {
  if (!stored || typeof stored !== 'object') return DEFAULT_EQUALIZER;
  const candidate = stored as Partial<EqualizerSettings>;
  const storedGains = Array.isArray(candidate.gainsDb) ? candidate.gainsDb : [];
  return {
    isEnabled: candidate.isEnabled === true,
    gainsDb: EQUALIZER_BANDS.map((_, bandIndex) => clampGainDb(Number(storedGains[bandIndex] ?? 0))),
  };
}

/** The preset these gains match exactly, if any. */
export function findEqualizerPreset(gainsDb: readonly number[]): EqualizerPreset | null {
  return EQUALIZER_PRESETS.find((preset) => preset.gainsDb.every((gainDb, bandIndex) => gainDb === gainsDb[bandIndex])) ?? null;
}

/** True if every band is at 0 dB (the equaliser would change nothing). */
export function isFlatEqualizer(gainsDb: readonly number[]): boolean {
  return gainsDb.every((gainDb) => gainDb === 0);
}

/** Normalised biquad coefficients (a0 = 1). */
export interface BiquadCoefficients {
  b0: number;
  b1: number;
  b2: number;
  a1: number;
  a2: number;
}

/** Coefficients of one band at a sample rate (RBJ cookbook; shelves with slope 1, as Web Audio). */
export function getBiquadCoefficients(band: EqualizerBand, gainDb: number, sampleRate: number): BiquadCoefficients {
  const amplitude = Math.pow(10, gainDb / 40);
  const omega = (2 * Math.PI * Math.min(band.frequencyHz, sampleRate * 0.49)) / sampleRate;
  const cosOmega = Math.cos(omega);
  const sinOmega = Math.sin(omega);

  let b0: number, b1: number, b2: number, a0: number, a1: number, a2: number;
  if (band.type === 'peaking') {
    const alpha = sinOmega / (2 * PEAKING_Q);
    b0 = 1 + alpha * amplitude;
    b1 = -2 * cosOmega;
    b2 = 1 - alpha * amplitude;
    a0 = 1 + alpha / amplitude;
    a1 = -2 * cosOmega;
    a2 = 1 - alpha / amplitude;
  } else {
    // Shelf slope S = 1: alpha = sin(ω)/2 · √2.
    const twoRootAAlpha = 2 * Math.sqrt(amplitude) * (sinOmega / 2) * Math.SQRT2;
    const plus = amplitude + 1;
    const minus = amplitude - 1;
    if (band.type === 'lowshelf') {
      b0 = amplitude * (plus - minus * cosOmega + twoRootAAlpha);
      b1 = 2 * amplitude * (minus - plus * cosOmega);
      b2 = amplitude * (plus - minus * cosOmega - twoRootAAlpha);
      a0 = plus + minus * cosOmega + twoRootAAlpha;
      a1 = -2 * (minus + plus * cosOmega);
      a2 = plus + minus * cosOmega - twoRootAAlpha;
    } else {
      b0 = amplitude * (plus + minus * cosOmega + twoRootAAlpha);
      b1 = -2 * amplitude * (minus + plus * cosOmega);
      b2 = amplitude * (plus + minus * cosOmega - twoRootAAlpha);
      a0 = plus - minus * cosOmega + twoRootAAlpha;
      a1 = 2 * (minus - plus * cosOmega);
      a2 = plus - minus * cosOmega - twoRootAAlpha;
    }
  }
  return { b0: b0 / a0, b1: b1 / a0, b2: b2 / a0, a1: a1 / a0, a2: a2 / a0 };
}

/** Gain in dB of one biquad at a frequency. */
function getBiquadResponseDb(coefficients: BiquadCoefficients, frequencyHz: number, sampleRate: number): number {
  const omega = (2 * Math.PI * frequencyHz) / sampleRate;
  // H(e^jω) = (b0 + b1 e^-jω + b2 e^-2jω) / (1 + a1 e^-jω + a2 e^-2jω)
  const cos1 = Math.cos(omega);
  const sin1 = Math.sin(omega);
  const cos2 = Math.cos(2 * omega);
  const sin2 = Math.sin(2 * omega);
  const numeratorReal = coefficients.b0 + coefficients.b1 * cos1 + coefficients.b2 * cos2;
  const numeratorImaginary = -(coefficients.b1 * sin1 + coefficients.b2 * sin2);
  const denominatorReal = 1 + coefficients.a1 * cos1 + coefficients.a2 * cos2;
  const denominatorImaginary = -(coefficients.a1 * sin1 + coefficients.a2 * sin2);
  const magnitudeSquared =
    (numeratorReal * numeratorReal + numeratorImaginary * numeratorImaginary) /
    (denominatorReal * denominatorReal + denominatorImaginary * denominatorImaginary);
  return 10 * Math.log10(magnitudeSquared);
}

/** Combined gain in dB of all five bands at a frequency: the curve drawn in Settings. */
export function getEqualizerResponseDb(gainsDb: readonly number[], frequencyHz: number, sampleRate = 48000): number {
  let totalDb = 0;
  EQUALIZER_BANDS.forEach((band, bandIndex) => {
    const gainDb = gainsDb[bandIndex] ?? 0;
    if (gainDb !== 0) totalDb += getBiquadResponseDb(getBiquadCoefficients(band, gainDb, sampleRate), frequencyHz, sampleRate);
  });
  return totalDb;
}

/** Frequencies for drawing the curve: evenly spaced on a log scale from 20 Hz to 20 kHz. */
export function getResponseFrequencies(pointCount: number): number[] {
  return Array.from({ length: pointCount }, (_, pointIndex) => 20 * Math.pow(1000, pointIndex / Math.max(1, pointCount - 1)));
}
