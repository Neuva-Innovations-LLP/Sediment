/**
 * engines/__tests__/pitch-detection.test.ts
 *
 * The tuner's pitch detection on generated tones.
 */

import { describePitch, detectPitch, getMedian } from '@/engines/pitch-detection';

/** A tone with a few harmonics, like a plucked string, at `frequencyHz`. */
function makeTone(frequencyHz: number, sampleRate = 48000, length = 4096, amplitude = 0.4): Float32Array {
  const samples = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const phase = (2 * Math.PI * frequencyHz * index) / sampleRate;
    samples[index] = amplitude * (Math.sin(phase) + 0.5 * Math.sin(2 * phase) + 0.25 * Math.sin(3 * phase)) / 1.75;
  }
  return samples;
}

describe('detectPitch', () => {
  it.each([41.2, 82.41, 110, 196, 440, 659.25, 1046.5])('finds %f Hz within a few cents', (frequencyHz) => {
    const reading = detectPitch(makeTone(frequencyHz), 48000);
    expect(reading).not.toBeNull();
    const cents = 1200 * Math.log2((reading?.frequencyHz ?? 0) / frequencyHz);
    expect(Math.abs(cents)).toBeLessThan(3);
  });

  it('works at 44.1 kHz too', () => {
    expect(detectPitch(makeTone(146.83, 44100), 44100)?.frequencyHz).toBeCloseTo(146.83, 0);
  });

  it('returns null for silence and for noise', () => {
    expect(detectPitch(new Float32Array(4096), 48000)).toBeNull();
    let seed = 7;
    const noise = Float32Array.from({ length: 4096 }, () => {
      seed = (seed * 16807) % 2147483647;
      return (seed / 2147483647 - 0.5) * 0.8;
    });
    expect(detectPitch(noise, 48000)).toBeNull();
  });
});

describe('describePitch', () => {
  it('names the note and how far off it is', () => {
    expect(describePitch(440)).toMatchObject({ noteName: 'A', octave: 4, cents: 0, midiNote: 69 });
    expect(describePitch(445)).toMatchObject({ noteName: 'A', octave: 4, cents: 20 });
    expect(describePitch(82.41)).toMatchObject({ noteName: 'E', octave: 2, cents: 0 });
    expect(describePitch(277.18)).toMatchObject({ noteName: 'C♯', octave: 4 });
  });

  it('follows a different concert pitch', () => {
    expect(describePitch(432, 432)).toMatchObject({ noteName: 'A', cents: 0 });
    expect(describePitch(440, 432).cents).toBe(32);
  });
});

describe('getMedian', () => {
  it('ignores a single outlier', () => {
    expect(getMedian([440, 441, 880, 439, 440])).toBe(440);
    expect(getMedian([])).toBeNull();
  });
});
