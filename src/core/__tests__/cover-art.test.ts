/**
 * core/__tests__/cover-art.test.ts
 *
 * Generated covers are stable, valid and varied.
 */

import { getCoverBands, hashString } from '@/core/cover-art';

describe('getCoverBands', () => {
  it('gives the same cover for the same seed', () => {
    expect(getCoverBands('01HXYZ', 10)).toEqual(getCoverBands('01HXYZ', 10));
  });

  it('makes 3 to 5 bands that fill the cover, with no repeated neighbours', () => {
    for (const seed of ['a', 'b', 'playlist-7', '01J0000000', 'Harbour']) {
      const bands = getCoverBands(seed, 10);
      expect(bands.length).toBeGreaterThanOrEqual(3);
      expect(bands.length).toBeLessThanOrEqual(5);
      expect(bands.reduce((sum, band) => sum + band.heightRatio, 0)).toBeCloseTo(1);
      bands.forEach((band, index) => {
        expect(band.colorIndex).toBeGreaterThanOrEqual(0);
        expect(band.colorIndex).toBeLessThan(10);
        if (index > 0) expect(band.colorIndex).not.toBe(bands[index - 1].colorIndex);
      });
    }
  });

  it('varies between seeds', () => {
    const covers = new Set(['a', 'b', 'c', 'd', 'e', 'f'].map((seed) => JSON.stringify(getCoverBands(seed, 10))));
    expect(covers.size).toBeGreaterThan(4);
  });
});

describe('hashString', () => {
  it('is stable and unsigned', () => {
    expect(hashString('sediment')).toBe(hashString('sediment'));
    expect(hashString('sediment')).toBeGreaterThanOrEqual(0);
  });
});
