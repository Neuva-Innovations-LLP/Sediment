/**
 * engines/audio-analysis.ts
 *
 * Listens to decoded audio and estimates what a songwriter wants to know
 * about a recording: tempo, key, tuning (how far from A = 440 Hz) and
 * loudness. Pure: it takes mono samples, so tests run on generated signals;
 * services/audio-analysis-service.ts decodes the file.
 *
 * Methods (classic signal processing, no model):
 * - Tempo: spectral-flux onset strength, autocorrelated over 50–220 BPM,
 *   weighted towards common tempos (a log-normal around 120 BPM) so the
 *   answer isn't half or double the felt beat. Half and double are offered
 *   as alternatives.
 * - Tuning: strong spectral peaks are compared with the nearest equal-tempered
 *   note; their weighted circular mean is the offset in cents.
 * - Key: a chroma profile (energy per pitch class, tuning-corrected) is
 *   correlated with the Krumhansl–Kessler major and minor key profiles.
 * - Loudness: peak and RMS level in dBFS.
 *
 * Results carry a confidence from 0 to 1 so the screen can say how sure it is.
 * Hums and solo voice give weaker key and tempo evidence than full mixes.
 */

import { formatMusicalKey, KEY_ROOTS } from '@/core/musical-details';

/** Sample rate the service decodes to. Enough for pitch up to ~5 kHz, light on memory. */
export const ANALYSIS_SAMPLE_RATE = 22050;

/** At most this much audio is analysed for key and tuning (from the middle of long files), to keep it quick on a phone. */
export const MAX_ANALYSIS_SECONDS = 60;

/** Tempo needs less: the middle 30 seconds hold plenty of beats. */
const MAX_TEMPO_SECONDS = 30;

/** Tempo search range. */
const MIN_TEMPO_BPM = 50;
const MAX_TEMPO_BPM = 220;

/** FFT sizes and hops (samples at ANALYSIS_SAMPLE_RATE). */
const ONSET_FFT_SIZE = 1024;
const ONSET_HOP = 256;
const CHROMA_FFT_SIZE = 8192;
const CHROMA_HOP = 8192;

/** Pitch range used for key and tuning: C2 to C7. */
const MIN_PITCH_HZ = 65;
const MAX_PITCH_HZ = 2100;

/** Krumhansl–Kessler key profiles, starting on the tonic. */
const MAJOR_PROFILE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_PROFILE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

/** Tempo estimate. */
export interface TempoEstimate {
  /** Rounded beats per minute. */
  bpm: number;
  /** 0 (a guess) to 1 (clear beat). */
  confidence: number;
}

/** Key estimate. */
export interface KeyEstimate {
  /** Stored form, e.g. "A minor". */
  musicalKey: string;
  /** 0 to 1: how far ahead of the next-best key it is. */
  confidence: number;
  /** The next-best key, often the relative major or minor. */
  runnerUp: string;
}

/** Everything the analysis finds. Null fields mean there wasn't enough evidence. */
export interface AudioAnalysis {
  tempo: TempoEstimate | null;
  key: KeyEstimate | null;
  /** Offset from A = 440 Hz tuning in cents (−50 to +50), or null if too little pitched sound. */
  tuningCents: number | null;
  /** Loudest sample, in dBFS (0 = full scale). */
  peakDb: number;
  /** Average level, in dBFS. */
  rmsDb: number;
  /** Seconds of audio analysed. */
  analysedSeconds: number;
}

/** Lets long analyses hand control back to the UI now and then. Tests pass nothing. */
export type YieldAsync = () => Promise<void>;

// ---------------------------------------------------------------------------
// FFT
// ---------------------------------------------------------------------------

/** In-place iterative radix-2 FFT. `real` and `imaginary` must have a power-of-two length. */
export function fftInPlace(real: Float64Array, imaginary: Float64Array): void {
  const size = real.length;
  // Bit-reversal permutation.
  for (let index = 1, reversed = 0; index < size; index += 1) {
    let bit = size >> 1;
    for (; reversed & bit; bit >>= 1) reversed ^= bit;
    reversed ^= bit;
    if (index < reversed) {
      [real[index], real[reversed]] = [real[reversed], real[index]];
      [imaginary[index], imaginary[reversed]] = [imaginary[reversed], imaginary[index]];
    }
  }
  for (let length = 2; length <= size; length <<= 1) {
    const angle = (-2 * Math.PI) / length;
    const stepReal = Math.cos(angle);
    const stepImaginary = Math.sin(angle);
    for (let start = 0; start < size; start += length) {
      let twiddleReal = 1;
      let twiddleImaginary = 0;
      for (let offset = 0; offset < length / 2; offset += 1) {
        const evenIndex = start + offset;
        const oddIndex = evenIndex + length / 2;
        const oddReal = real[oddIndex] * twiddleReal - imaginary[oddIndex] * twiddleImaginary;
        const oddImaginary = real[oddIndex] * twiddleImaginary + imaginary[oddIndex] * twiddleReal;
        real[oddIndex] = real[evenIndex] - oddReal;
        imaginary[oddIndex] = imaginary[evenIndex] - oddImaginary;
        real[evenIndex] += oddReal;
        imaginary[evenIndex] += oddImaginary;
        const nextTwiddleReal = twiddleReal * stepReal - twiddleImaginary * stepImaginary;
        twiddleImaginary = twiddleReal * stepImaginary + twiddleImaginary * stepReal;
        twiddleReal = nextTwiddleReal;
      }
    }
  }
}

/** A Hann window of `size` points. */
function createHannWindow(size: number): Float64Array {
  const window = new Float64Array(size);
  for (let index = 0; index < size; index += 1) window[index] = 0.5 - 0.5 * Math.cos((2 * Math.PI * index) / (size - 1));
  return window;
}

/** Magnitude spectrum (first half) of one windowed frame. Reuses the given buffers. */
function computeMagnitudes(samples: Float32Array, start: number, window: Float64Array, real: Float64Array, imaginary: Float64Array, magnitudes: Float64Array): void {
  const size = window.length;
  for (let index = 0; index < size; index += 1) {
    real[index] = (samples[start + index] ?? 0) * window[index];
    imaginary[index] = 0;
  }
  fftInPlace(real, imaginary);
  // sqrt of squares: Math.hypot is much slower in Hermes.
  for (let bin = 0; bin < size / 2; bin += 1) magnitudes[bin] = Math.sqrt(real[bin] * real[bin] + imaginary[bin] * imaginary[bin]);
}

// ---------------------------------------------------------------------------
// Loudness
// ---------------------------------------------------------------------------

/** Peak and RMS level in dBFS (floored at −120). */
export function measureLevels(samples: Float32Array): { peakDb: number; rmsDb: number } {
  let peak = 0;
  let sumOfSquares = 0;
  for (let index = 0; index < samples.length; index += 1) {
    const magnitude = Math.abs(samples[index]);
    if (magnitude > peak) peak = magnitude;
    sumOfSquares += samples[index] * samples[index];
  }
  const toDb = (level: number) => Math.max(-120, 20 * Math.log10(level || 1e-6));
  return { peakDb: toDb(peak), rmsDb: toDb(Math.sqrt(sumOfSquares / Math.max(1, samples.length))) };
}

// ---------------------------------------------------------------------------
// Tempo
// ---------------------------------------------------------------------------

/** Onset strength per hop: positive change in log-magnitude spectrum, with its local average removed. */
async function computeOnsetEnvelope(samples: Float32Array, yieldAsync: YieldAsync): Promise<Float64Array> {
  const frameCount = Math.max(0, Math.floor((samples.length - ONSET_FFT_SIZE) / ONSET_HOP) + 1);
  const window = createHannWindow(ONSET_FFT_SIZE);
  const real = new Float64Array(ONSET_FFT_SIZE);
  const imaginary = new Float64Array(ONSET_FFT_SIZE);
  const magnitudes = new Float64Array(ONSET_FFT_SIZE / 2);
  let previous = new Float64Array(ONSET_FFT_SIZE / 2);
  let current = new Float64Array(ONSET_FFT_SIZE / 2);
  const flux = new Float64Array(frameCount);

  for (let frame = 0; frame < frameCount; frame += 1) {
    computeMagnitudes(samples, frame * ONSET_HOP, window, real, imaginary, magnitudes);
    let frameFlux = 0;
    for (let bin = 1; bin < ONSET_FFT_SIZE / 2; bin += 1) {
      current[bin] = Math.log(1 + 100 * magnitudes[bin]);
      const rise = current[bin] - previous[bin];
      if (rise > 0) frameFlux += rise;
    }
    flux[frame] = frame === 0 ? 0 : frameFlux;
    [previous, current] = [current, previous];
    if (frame % 256 === 255) await yieldAsync();
  }

  // Subtract a moving average (~0.4 s) so slow swells don't count as beats.
  const halfWidth = Math.round((0.2 * ANALYSIS_SAMPLE_RATE) / ONSET_HOP);
  const envelope = new Float64Array(frameCount);
  let runningSum = 0;
  for (let index = 0; index < Math.min(frameCount, halfWidth); index += 1) runningSum += flux[index];
  for (let frame = 0; frame < frameCount; frame += 1) {
    const addIndex = frame + halfWidth;
    const removeIndex = frame - halfWidth - 1;
    if (addIndex < frameCount) runningSum += flux[addIndex];
    if (removeIndex >= 0) runningSum -= flux[removeIndex];
    const windowLength = Math.min(frameCount, addIndex + 1) - Math.max(0, removeIndex + 1);
    envelope[frame] = Math.max(0, flux[frame] - runningSum / Math.max(1, windowLength));
  }
  return envelope;
}

/** Tempo from an onset envelope sampled every `hopSeconds`. Exported for tests. */
export function estimateTempoFromEnvelope(envelope: Float64Array, hopSeconds: number): TempoEstimate | null {
  const minLag = Math.max(1, Math.floor(60 / MAX_TEMPO_BPM / hopSeconds));
  const maxLag = Math.ceil(60 / MIN_TEMPO_BPM / hopSeconds);
  if (envelope.length < maxLag * 4) return null;

  let mean = 0;
  for (const value of envelope) mean += value;
  mean /= envelope.length;
  const centered = envelope.map((value) => value - mean);
  let energy = 0;
  for (const value of centered) energy += value * value;
  if (energy <= 1e-9) return null;

  const scores = new Float64Array(maxLag + 2);
  const raw = new Float64Array(maxLag + 2);
  for (let lag = minLag; lag <= maxLag + 1; lag += 1) {
    let sum = 0;
    for (let index = lag; index < centered.length; index += 1) sum += centered[index] * centered[index - lag];
    // Normalise by overlap so long lags aren't penalised.
    raw[lag] = sum / (centered.length - lag) / (energy / centered.length);
    // Prefer tempos people tap along to: log-normal weight centred on 120 BPM, one octave wide.
    const bpm = 60 / (lag * hopSeconds);
    const weight = Math.exp(-0.5 * Math.log2(bpm / 120) ** 2);
    scores[lag] = raw[lag] * weight;
  }

  let bestLag = minLag;
  for (let lag = minLag; lag <= maxLag; lag += 1) if (scores[lag] > scores[bestLag]) bestLag = lag;
  if (raw[bestLag] <= 0) return null;

  // Parabolic interpolation around the peak for a fractional lag.
  const before = raw[bestLag - 1] ?? raw[bestLag];
  const after = raw[bestLag + 1] ?? raw[bestLag];
  const curvature = before - 2 * raw[bestLag] + after;
  const shift = curvature < 0 ? Math.max(-0.5, Math.min(0.5, (0.5 * (before - after)) / curvature)) : 0;
  const bpm = 60 / ((bestLag + shift) * hopSeconds);

  // Confidence: how far the peak stands above the typical correlation in range.
  let positiveSum = 0;
  let count = 0;
  for (let lag = minLag; lag <= maxLag; lag += 1) {
    positiveSum += Math.max(0, raw[lag]);
    count += 1;
  }
  const typical = positiveSum / Math.max(1, count);
  const confidence = Math.max(0, Math.min(1, (raw[bestLag] - typical) / (raw[bestLag] + 1e-9)));
  return { bpm: Math.round(bpm), confidence: Math.round(confidence * 100) / 100 };
}

/** Half- and double-time alternatives within the app's tempo range. */
export function getTempoAlternatives(bpm: number): number[] {
  return [Math.round(bpm / 2), Math.round(bpm * 2)].filter((candidate) => candidate >= 30 && candidate <= 300);
}

// ---------------------------------------------------------------------------
// Tuning and key
// ---------------------------------------------------------------------------

/** Spectral peaks of one frame in the pitch range: frequency (Hz) and magnitude. */
function findPeaks(magnitudes: Float64Array, binHz: number): { frequencyHz: number; magnitude: number }[] {
  const peaks: { frequencyHz: number; magnitude: number }[] = [];
  const firstBin = Math.max(2, Math.floor(MIN_PITCH_HZ / binHz));
  const lastBin = Math.min(magnitudes.length - 2, Math.ceil(MAX_PITCH_HZ / binHz));
  let frameMax = 0;
  for (let bin = firstBin; bin <= lastBin; bin += 1) frameMax = Math.max(frameMax, magnitudes[bin]);
  if (frameMax <= 1e-6) return peaks;
  for (let bin = firstBin; bin <= lastBin; bin += 1) {
    const magnitude = magnitudes[bin];
    if (magnitude < frameMax * 0.05 || magnitude <= magnitudes[bin - 1] || magnitude < magnitudes[bin + 1]) continue;
    // Quadratic interpolation on log magnitudes for a sub-bin frequency.
    const left = Math.log(magnitudes[bin - 1] + 1e-12);
    const centre = Math.log(magnitude + 1e-12);
    const right = Math.log(magnitudes[bin + 1] + 1e-12);
    const denominator = left - 2 * centre + right;
    const offset = denominator < 0 ? (0.5 * (left - right)) / denominator : 0;
    peaks.push({ frequencyHz: (bin + offset) * binHz, magnitude });
  }
  return peaks;
}

/** Fractional MIDI note number of a frequency (A4 = 69). */
function toMidi(frequencyHz: number): number {
  return 69 + 12 * Math.log2(frequencyHz / 440);
}

/** Pearson correlation of two 12-element arrays. */
function correlate(first: readonly number[], second: readonly number[]): number {
  const meanFirst = first.reduce((sum, value) => sum + value, 0) / 12;
  const meanSecond = second.reduce((sum, value) => sum + value, 0) / 12;
  let numerator = 0;
  let firstSquares = 0;
  let secondSquares = 0;
  for (let index = 0; index < 12; index += 1) {
    const firstDeviation = first[index] - meanFirst;
    const secondDeviation = second[index] - meanSecond;
    numerator += firstDeviation * secondDeviation;
    firstSquares += firstDeviation * firstDeviation;
    secondSquares += secondDeviation * secondDeviation;
  }
  return firstSquares > 0 && secondSquares > 0 ? numerator / Math.sqrt(firstSquares * secondSquares) : 0;
}

/** Key from a 12-bin chroma profile (index 0 = C). Exported for tests. */
export function estimateKeyFromChroma(chroma: readonly number[]): KeyEstimate | null {
  const total = chroma.reduce((sum, value) => sum + value, 0);
  if (total <= 0) return null;
  const candidates: { musicalKey: string; score: number }[] = [];
  for (let tonic = 0; tonic < 12; tonic += 1) {
    // Rotate the chroma so the candidate tonic is first.
    const rotated = Array.from({ length: 12 }, (_, offset) => chroma[(tonic + offset) % 12]);
    candidates.push({ musicalKey: formatMusicalKey(KEY_ROOTS[tonic], 'major'), score: correlate(rotated, MAJOR_PROFILE) });
    candidates.push({ musicalKey: formatMusicalKey(KEY_ROOTS[tonic], 'minor'), score: correlate(rotated, MINOR_PROFILE) });
  }
  candidates.sort((first, second) => second.score - first.score);
  const [best, runnerUp] = candidates;
  if (best.score <= 0.2) return null;
  // A clear key wins by 0.1 or more in correlation; scale that to 0–1.
  const confidence = Math.max(0, Math.min(1, (best.score - runnerUp.score) * 6 + (best.score - 0.5)));
  return { musicalKey: best.musicalKey, confidence: Math.round(confidence * 100) / 100, runnerUp: runnerUp.musicalKey };
}

/** Tuning offset and tuning-corrected chroma from the spectrum. */
async function computePitchProfile(samples: Float32Array, yieldAsync: YieldAsync): Promise<{ tuningCents: number | null; chroma: number[] }> {
  const frameCount = Math.max(0, Math.floor((samples.length - CHROMA_FFT_SIZE) / CHROMA_HOP) + 1);
  const window = createHannWindow(CHROMA_FFT_SIZE);
  const real = new Float64Array(CHROMA_FFT_SIZE);
  const imaginary = new Float64Array(CHROMA_FFT_SIZE);
  const magnitudes = new Float64Array(CHROMA_FFT_SIZE / 2);
  const binHz = ANALYSIS_SAMPLE_RATE / CHROMA_FFT_SIZE;
  const framePeaks: { frequencyHz: number; magnitude: number }[][] = [];

  // Pass 1: tuning, as the weighted circular mean of each peak's distance from the nearest note.
  let sumSin = 0;
  let sumCos = 0;
  let totalWeight = 0;
  for (let frame = 0; frame < frameCount; frame += 1) {
    computeMagnitudes(samples, frame * CHROMA_HOP, window, real, imaginary, magnitudes);
    const peaks = findPeaks(magnitudes, binHz);
    framePeaks.push(peaks);
    for (const peak of peaks) {
      const deviation = toMidi(peak.frequencyHz) - Math.round(toMidi(peak.frequencyHz));
      const weight = Math.sqrt(peak.magnitude);
      sumSin += Math.sin(2 * Math.PI * deviation) * weight;
      sumCos += Math.cos(2 * Math.PI * deviation) * weight;
      totalWeight += weight;
    }
    if (frame % 8 === 7) await yieldAsync();
  }
  const hasPitch = totalWeight > 0 && Math.hypot(sumSin, sumCos) / totalWeight > 0.15;
  const tuningSemitones = hasPitch ? Math.atan2(sumSin, sumCos) / (2 * Math.PI) : 0;

  // Pass 2: chroma with tuning removed. Each frame is normalised so loud passages don't dominate.
  const chroma = new Array<number>(12).fill(0);
  for (const peaks of framePeaks) {
    const frameChroma = new Array<number>(12).fill(0);
    for (const peak of peaks) {
      const pitchClass = (((Math.round(toMidi(peak.frequencyHz) - tuningSemitones) % 12) + 12) % 12) as number;
      frameChroma[pitchClass] += Math.sqrt(peak.magnitude);
    }
    const frameTotal = frameChroma.reduce((sum, value) => sum + value, 0);
    if (frameTotal > 0) for (let index = 0; index < 12; index += 1) chroma[index] += frameChroma[index] / frameTotal;
  }
  // MIDI 60 is C, so pitch class 0 = C, matching KEY_ROOTS.
  return { tuningCents: hasPitch ? Math.round(tuningSemitones * 100) : null, chroma };
}

// ---------------------------------------------------------------------------
// Entry point
// ---------------------------------------------------------------------------

/**
 * The part of a recording to analyse: all of it if short, otherwise
 * MAX_ANALYSIS_SECONDS from the middle (intros and outros are often sparse).
 */
export function selectAnalysisWindow(samples: Float32Array, sampleRate: number, maxSeconds: number = MAX_ANALYSIS_SECONDS): Float32Array {
  const maxLength = maxSeconds * sampleRate;
  if (samples.length <= maxLength) return samples;
  const start = Math.floor((samples.length - maxLength) / 2);
  return samples.subarray(start, start + maxLength);
}

/** Analyses mono samples at ANALYSIS_SAMPLE_RATE. */
export async function analyseAudioAsync(samples: Float32Array, yieldAsync: YieldAsync = async () => undefined): Promise<AudioAnalysis> {
  const window = selectAnalysisWindow(samples, ANALYSIS_SAMPLE_RATE);
  const levels = measureLevels(window);
  // Near-silence: nothing to find.
  if (levels.peakDb < -60) {
    return { tempo: null, key: null, tuningCents: null, ...levels, analysedSeconds: window.length / ANALYSIS_SAMPLE_RATE };
  }
  const envelope = await computeOnsetEnvelope(selectAnalysisWindow(window, ANALYSIS_SAMPLE_RATE, MAX_TEMPO_SECONDS), yieldAsync);
  const tempo = estimateTempoFromEnvelope(envelope, ONSET_HOP / ANALYSIS_SAMPLE_RATE);
  const { tuningCents, chroma } = await computePitchProfile(window, yieldAsync);
  return {
    tempo,
    key: estimateKeyFromChroma(chroma),
    tuningCents,
    ...levels,
    analysedSeconds: window.length / ANALYSIS_SAMPLE_RATE,
  };
}

/** A plain word for a confidence value, for the screen. */
export function describeConfidence(confidence: number): string {
  if (confidence >= 0.6) return 'clear';
  if (confidence >= 0.3) return 'likely';
  return 'a guess';
}
