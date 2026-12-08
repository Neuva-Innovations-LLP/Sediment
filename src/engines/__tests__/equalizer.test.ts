/**
 * engines/__tests__/equalizer.test.ts
 *
 * Equaliser settings are read safely, presets are found, and the filter
 * maths gives the boosts and cuts the sliders say.
 */

import {
  clampGainDb,
  DEFAULT_EQUALIZER,
  EQUALIZER_BANDS,
  EQUALIZER_PRESETS,
  findEqualizerPreset,
  getEqualizerResponseDb,
  getResponseFrequencies,
  isFlatEqualizer,
  MAX_EQUALIZER_GAIN_DB,
  normalizeEqualizer,
} from '@/engines/equalizer';

describe('reading settings', () => {
  it('clamps and rounds gains', () => {
    expect(clampGainDb(30)).toBe(MAX_EQUALIZER_GAIN_DB);
    expect(clampGainDb(-30)).toBe(-MAX_EQUALIZER_GAIN_DB);
    expect(clampGainDb(2.4)).toBe(2);
    expect(clampGainDb(Number.NaN)).toBe(0);
    expect(Object.is(clampGainDb(-0.2), -0)).toBe(false);
  });

  it('turns anything stored into valid settings', () => {
    expect(normalizeEqualizer(null)).toEqual(DEFAULT_EQUALIZER);
    expect(normalizeEqualizer('junk')).toEqual(DEFAULT_EQUALIZER);
    expect(normalizeEqualizer({ isEnabled: true, gainsDb: [3, 'x', 99] })).toEqual({ isEnabled: true, gainsDb: [3, 0, 12, 0, 0] });
  });

  it('finds presets and flat curves', () => {
    for (const preset of EQUALIZER_PRESETS) {
      expect(preset.gainsDb).toHaveLength(EQUALIZER_BANDS.length);
      expect(findEqualizerPreset(preset.gainsDb)?.id).toBe(preset.id);
    }
    expect(findEqualizerPreset([1, 2, 3, 4, 5])).toBeNull();
    expect(isFlatEqualizer([0, 0, 0, 0, 0])).toBe(true);
    expect(isFlatEqualizer([0, 1, 0, 0, 0])).toBe(false);
  });
});

describe('response', () => {
  it('is 0 dB everywhere when flat', () => {
    for (const frequency of getResponseFrequencies(20)) expect(getEqualizerResponseDb([0, 0, 0, 0, 0], frequency)).toBeCloseTo(0, 6);
  });

  it('gives the full gain at a peak centre and little far away', () => {
    expect(getEqualizerResponseDb([0, 0, 6, 0, 0], 1000)).toBeCloseTo(6, 1);
    expect(Math.abs(getEqualizerResponseDb([0, 0, 6, 0, 0], 50))).toBeLessThan(0.5);
    expect(getEqualizerResponseDb([0, 0, -6, 0, 0], 1000)).toBeCloseTo(-6, 1);
  });

  it('shelves boost the ends: bass below, air above', () => {
    expect(getEqualizerResponseDb([8, 0, 0, 0, 0], 25)).toBeCloseTo(8, 0);
    expect(Math.abs(getEqualizerResponseDb([8, 0, 0, 0, 0], 5000))).toBeLessThan(0.3);
    expect(getEqualizerResponseDb([0, 0, 0, 0, 8], 19000)).toBeGreaterThan(7);
    expect(Math.abs(getEqualizerResponseDb([0, 0, 0, 0, 8], 100))).toBeLessThan(0.3);
  });

  it('spaces curve points on a log scale from 20 Hz to 20 kHz', () => {
    const frequencies = getResponseFrequencies(4);
    expect(frequencies[0]).toBeCloseTo(20);
    expect(frequencies[3]).toBeCloseTo(20000);
    expect(frequencies[2] / frequencies[1]).toBeCloseTo(frequencies[1] / frequencies[0]);
  });
});
