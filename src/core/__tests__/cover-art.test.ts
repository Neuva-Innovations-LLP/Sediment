/**
 * core/__tests__/cover-art.test.ts
 *
 * Generated covers are stable, follow key and tempo, and vary between ideas.
 */

import { getCircleOfFifthsIndex, getCoverDesign, getLayerCount, hashString, hslToHex } from '@/core/cover-art';

describe('hslToHex', () => {
  it('converts primaries and greys', () => {
    expect(hslToHex(0, 100, 50)).toBe('#ff0000');
    expect(hslToHex(120, 100, 50)).toBe('#00ff00');
    expect(hslToHex(240, 100, 50)).toBe('#0000ff');
    expect(hslToHex(30, 0, 50)).toBe('#808080');
    expect(hslToHex(-330, 100, 50)).toBe(hslToHex(30, 100, 50));
  });
});

describe('getCircleOfFifthsIndex', () => {
  it('places keys round the circle, minors with their relative major', () => {
    expect(getCircleOfFifthsIndex('C major')).toBe(0);
    expect(getCircleOfFifthsIndex('G major')).toBe(1);
    expect(getCircleOfFifthsIndex('F major')).toBe(11);
    expect(getCircleOfFifthsIndex('A minor')).toBe(0);
    expect(getCircleOfFifthsIndex('E minor')).toBe(1);
    expect(getCircleOfFifthsIndex(null)).toBeNull();
  });
});

describe('getLayerCount', () => {
  it('adds layers as the tempo rises', () => {
    expect(getLayerCount(60)).toBe(3);
    expect(getLayerCount(null)).toBe(4);
    expect(getLayerCount(120)).toBe(5);
    expect(getLayerCount(174)).toBe(6);
  });
});

describe('getCoverDesign', () => {
  it('gives the same cover for the same input', () => {
    const input = { seed: '01HXYZ', musicalKey: 'A minor', tempoBpm: 92 };
    expect(getCoverDesign(input)).toEqual(getCoverDesign(input));
  });

  it('draws valid closed layers and an accent line', () => {
    const design = getCoverDesign({ seed: 'idea-1', musicalKey: 'D major', tempoBpm: 150 });
    expect(design.layers).toHaveLength(6);
    for (const layer of design.layers) {
      expect(layer.color).toMatch(/^#[0-9a-f]{6}$/);
      expect(layer.path).toMatch(/^M [\d.]+ [\d.-]+ Q .* L 100 100 L 0 100 Z$/);
    }
    expect(design.accentPath.startsWith('M 0 ')).toBe(true);
  });

  it('colours by key: different keys differ, relative minor is darker', () => {
    const cMajor = getCoverDesign({ seed: 'same', musicalKey: 'C major', tempoBpm: 100 });
    const fSharp = getCoverDesign({ seed: 'same', musicalKey: 'F♯ major', tempoBpm: 100 });
    const aMinor = getCoverDesign({ seed: 'same', musicalKey: 'A minor', tempoBpm: 100 });
    expect(cMajor.layers[0].color).not.toBe(fSharp.layers[0].color);
    const brightness = (hex: string) => parseInt(hex.slice(1, 3), 16) + parseInt(hex.slice(3, 5), 16) + parseInt(hex.slice(5, 7), 16);
    expect(brightness(aMinor.layers[0].color)).toBeLessThan(brightness(cMajor.layers[0].color));
  });

  it('varies between ideas', () => {
    const covers = new Set(['a', 'b', 'c', 'd', 'e', 'f'].map((seed) => JSON.stringify(getCoverDesign({ seed }))));
    expect(covers.size).toBe(6);
  });
});

describe('hashString', () => {
  it('is stable and unsigned', () => {
    expect(hashString('sediment')).toBe(hashString('sediment'));
    expect(hashString('sediment')).toBeGreaterThanOrEqual(0);
  });
});
