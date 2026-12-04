/**
 * core/__tests__/musical-details.test.ts
 *
 * Key formatting and tap tempo.
 */

import {
  addTempoTap,
  calculateTapTempoBpm,
  clampTempoBpm,
  formatMusicalDetails,
  formatMusicalKey,
  formatShortKey,
  parseMusicalKey,
  TAP_TEMPO_RESET_MS,
} from '@/core/musical-details';

describe('musical keys', () => {
  it('round-trips a key through its stored string', () => {
    const storedKey = formatMusicalKey('F♯', 'minor');
    expect(storedKey).toBe('F♯ minor');
    expect(parseMusicalKey(storedKey)).toEqual({ keyRoot: 'F♯', keyQuality: 'minor' });
  });

  it('rejects strings it did not write', () => {
    expect(parseMusicalKey('H dorian')).toBeNull();
    expect(parseMusicalKey(null)).toBeNull();
  });

  it('shortens keys for lists', () => {
    expect(formatShortKey('A minor')).toBe('Am');
    expect(formatShortKey('E♭ major')).toBe('E♭');
  });

  it('summarises key and tempo together or alone', () => {
    expect(formatMusicalDetails('A minor', 92)).toBe('Am · 92 bpm');
    expect(formatMusicalDetails(null, 120)).toBe('120 bpm');
    expect(formatMusicalDetails(null, null)).toBe('');
  });
});

describe('tap tempo', () => {
  /** Taps at a steady interval starting at t = 1000 ms. */
  const tapSteadily = (intervalMs: number, tapCount: number) => {
    let tapTimesMs: number[] = [];
    for (let tapIndex = 0; tapIndex < tapCount; tapIndex += 1) {
      tapTimesMs = addTempoTap(tapTimesMs, 1000 + tapIndex * intervalMs);
    }
    return tapTimesMs;
  };

  it('needs two taps', () => {
    expect(calculateTapTempoBpm(tapSteadily(500, 1))).toBeNull();
  });

  it('reads 120 bpm from taps half a second apart', () => {
    expect(calculateTapTempoBpm(tapSteadily(500, 4))).toBe(120);
  });

  it('starts over after a pause', () => {
    const tapTimesMs = addTempoTap(tapSteadily(500, 4), 1000 + 3 * 500 + TAP_TEMPO_RESET_MS + 1);
    expect(tapTimesMs).toHaveLength(1);
  });

  it('keeps only recent taps so a tempo change shows quickly', () => {
    expect(tapSteadily(500, 30).length).toBeLessThanOrEqual(9);
  });

  it('clamps to the accepted range', () => {
    expect(clampTempoBpm(5)).toBe(30);
    expect(clampTempoBpm(999)).toBe(300);
    expect(clampTempoBpm(91.6)).toBe(92);
  });
});
