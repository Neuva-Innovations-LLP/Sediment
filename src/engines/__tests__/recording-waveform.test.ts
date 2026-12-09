/**
 * engines/__tests__/recording-waveform.test.ts
 *
 * Levels for the record screen's waveform.
 */

import { getLiveBars, normalizeMeterLevel, summarizeLevels } from '@/engines/recording-waveform';

describe('normalizeMeterLevel', () => {
  it('maps -60…0 dB to 0…1 and clamps', () => {
    expect(normalizeMeterLevel(0)).toBe(1);
    expect(normalizeMeterLevel(-30)).toBe(0.5);
    expect(normalizeMeterLevel(-90)).toBe(0);
    expect(normalizeMeterLevel(6)).toBe(1);
    expect(normalizeMeterLevel(undefined)).toBe(0);
    expect(normalizeMeterLevel(Number.NaN)).toBe(0);
  });
});

describe('getLiveBars', () => {
  it('pads silence at the start and keeps the newest at the end', () => {
    expect(getLiveBars([0.5, 1], 4)).toEqual([0, 0, 0.5, 1]);
    expect(getLiveBars([0.1, 0.2, 0.3, 0.4, 0.5], 3)).toEqual([0.3, 0.4, 0.5]);
  });
});

describe('summarizeLevels', () => {
  it('keeps the loudest level in each stretch', () => {
    expect(summarizeLevels([0.1, 0.9, 0.2, 0.3, 0.8, 0.1], 3)).toEqual([0.9, 0.3, 0.8]);
  });

  it('stretches short recordings and handles empty ones', () => {
    expect(summarizeLevels([0.4, 0.6], 4)).toEqual([0.4, 0.4, 0.6, 0.6]);
    expect(summarizeLevels([], 3)).toEqual([0, 0, 0]);
    expect(summarizeLevels([0.5], 0)).toEqual([]);
  });
});
