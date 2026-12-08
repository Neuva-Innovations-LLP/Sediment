/**
 * engines/__tests__/audio-analysis.test.ts
 *
 * Tempo, key, tuning and level estimates on generated signals with known answers.
 */

import {
  analyseAudioAsync,
  ANALYSIS_SAMPLE_RATE,
  describeConfidence,
  estimateKeyFromChroma,
  fftInPlace,
  getTempoAlternatives,
  measureLevels,
} from '@/engines/audio-analysis';

const RATE = ANALYSIS_SAMPLE_RATE;

/** Deterministic noise in −1…1. */
function createNoise(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) >>> 0;
    return state / 0x80000000 - 1;
  };
}

/** Short decaying noise bursts on every beat, plus a quiet sustained tone. */
function makeClickTrack(bpm: number, seconds: number): Float32Array {
  const samples = new Float32Array(Math.round(seconds * RATE));
  const noise = createNoise(7);
  const beatSamples = (60 / bpm) * RATE;
  for (let beat = 0; beat * beatSamples < samples.length; beat += 1) {
    const start = Math.round(beat * beatSamples);
    for (let offset = 0; offset < 2000 && start + offset < samples.length; offset += 1) {
      samples[start + offset] += 0.6 * noise() * Math.exp(-offset / 300);
    }
  }
  for (let index = 0; index < samples.length; index += 1) samples[index] += 0.05 * Math.sin((2 * Math.PI * 220 * index) / RATE);
  return samples;
}

/** Frequency of a MIDI note, optionally detuned in cents. */
const midiToHz = (midi: number, cents = 0) => 440 * 2 ** ((midi - 69 + cents / 100) / 12);

/** Chords (lists of MIDI notes) played one after another, each note with a few harmonics. */
function makeChordProgression(chords: number[][], secondsPerChord: number, cents = 0): Float32Array {
  const chordLength = Math.round(secondsPerChord * RATE);
  const samples = new Float32Array(chords.length * chordLength);
  chords.forEach((chord, chordIndex) => {
    for (let offset = 0; offset < chordLength; offset += 1) {
      const time = offset / RATE;
      let value = 0;
      for (const midi of chord) {
        const frequency = midiToHz(midi, cents);
        for (let harmonic = 1; harmonic <= 3; harmonic += 1) value += Math.sin(2 * Math.PI * frequency * harmonic * time) / (harmonic * 2);
      }
      samples[chordIndex * chordLength + offset] = (0.15 * value) / chord.length;
    }
  });
  return samples;
}

describe('fftInPlace', () => {
  it('puts a pure tone in its bin', () => {
    const size = 64;
    const real = Float64Array.from({ length: size }, (_, index) => Math.cos((2 * Math.PI * 5 * index) / size));
    const imaginary = new Float64Array(size);
    fftInPlace(real, imaginary);
    const magnitudes = Array.from({ length: size / 2 }, (_, bin) => Math.hypot(real[bin], imaginary[bin]));
    expect(magnitudes.indexOf(Math.max(...magnitudes))).toBe(5);
    expect(magnitudes[5]).toBeCloseTo(size / 2, 5);
  });
});

describe('measureLevels', () => {
  it('reports peak and RMS in dBFS', () => {
    const levels = measureLevels(Float32Array.from({ length: RATE }, (_, index) => 0.5 * Math.sin((2 * Math.PI * 440 * index) / RATE)));
    expect(levels.peakDb).toBeCloseTo(-6.02, 1);
    expect(levels.rmsDb).toBeCloseTo(-9.03, 1);
  });
});

describe('tempo', () => {
  it.each([90, 100, 128, 140])('finds %i BPM in a click track', async (bpm) => {
    const analysis = await analyseAudioAsync(makeClickTrack(bpm, 20));
    expect(analysis.tempo).not.toBeNull();
    expect(Math.abs((analysis.tempo?.bpm ?? 0) - bpm)).toBeLessThanOrEqual(2);
    expect(analysis.tempo?.confidence).toBeGreaterThan(0.3);
  });

  it('offers half and double time', () => {
    expect(getTempoAlternatives(140)).toEqual([70, 280]);
    expect(getTempoAlternatives(200)).toEqual([100]);
  });
});

describe('key', () => {
  it('finds C major in I–IV–V–I', async () => {
    const analysis = await analyseAudioAsync(makeChordProgression([[60, 64, 67], [65, 69, 72], [67, 71, 74], [60, 64, 67, 48]], 2));
    expect(analysis.key?.musicalKey).toBe('C major');
  });

  it('finds A minor in i–iv–V–i', async () => {
    const analysis = await analyseAudioAsync(makeChordProgression([[57, 60, 64, 45], [62, 65, 69], [64, 68, 71], [57, 60, 64, 45]], 2));
    expect(analysis.key?.musicalKey).toBe('A minor');
  });

  it('reads key profiles directly', () => {
    // G major scale weighted towards G, B, D.
    const chroma = [1, 0, 2, 0, 1, 0, 1, 3, 0, 1, 0, 2];
    expect(estimateKeyFromChroma(chroma)?.musicalKey).toBe('G major');
    expect(estimateKeyFromChroma(new Array(12).fill(0))).toBeNull();
  });
});

describe('tuning', () => {
  it('measures a sharp tuning in cents and still finds the key', async () => {
    const analysis = await analyseAudioAsync(makeChordProgression([[62, 66, 69], [67, 71, 74], [69, 73, 76], [62, 66, 69]], 2, 25));
    expect(analysis.tuningCents).not.toBeNull();
    expect(Math.abs((analysis.tuningCents ?? 0) - 25)).toBeLessThanOrEqual(4);
    expect(analysis.key?.musicalKey).toBe('D major');
  });
});

describe('silence', () => {
  it('finds nothing in silence', async () => {
    const analysis = await analyseAudioAsync(new Float32Array(RATE * 5));
    expect(analysis.tempo).toBeNull();
    expect(analysis.key).toBeNull();
    expect(analysis.tuningCents).toBeNull();
  });
});

describe('describeConfidence', () => {
  it('uses plain words', () => {
    expect(describeConfidence(0.8)).toBe('clear');
    expect(describeConfidence(0.4)).toBe('likely');
    expect(describeConfidence(0.1)).toBe('a guess');
  });
});
