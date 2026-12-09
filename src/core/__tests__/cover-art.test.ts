/**
 * core/__tests__/cover-art.test.ts
 *
 * Generated covers are stable, follow key and tempo, and vary between ideas.
 */

import { getBarsCoverDesign, getBlocksCoverDesign, getCircleOfFifthsIndex, getCoverDesign, getLayerCount, getRingsCoverDesign, hashString, hslToHex } from '@/core/cover-art';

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

describe('getRingsCoverDesign', () => {
  it('is stable for the same input', () => {
    const input = { seed: 'idea-1', musicalKey: 'E minor', tempoBpm: 96 };
    expect(getRingsCoverDesign(input)).toEqual(getRingsCoverDesign(input));
  });

  it('has more rings for faster songs, largest first, covering the canvas', () => {
    const slow = getRingsCoverDesign({ seed: 'x', tempoBpm: 70 });
    const fast = getRingsCoverDesign({ seed: 'x', tempoBpm: 160 });
    expect(fast.rings.length).toBeGreaterThan(slow.rings.length);
    for (const design of [slow, fast]) {
      const radii = design.rings.map((ring) => ring.radius);
      expect([...radii].sort((a, b) => b - a)).toEqual(radii);
      expect(radii[radii.length - 1]).toBeGreaterThan(0);
      // The outer ring reaches every corner.
      const corners = [[0, 0], [100, 0], [0, 100], [100, 100]];
      for (const [x, y] of corners) expect(Math.hypot(x - design.centerX, y - design.centerY)).toBeLessThanOrEqual(radii[0] + 1e-9);
      expect(radii).toContain(design.accentRadius);
    }
  });

  it('colours by key and is lighter at the centre', () => {
    const brightness = (hex: string) => parseInt(hex.slice(1, 3), 16) + parseInt(hex.slice(3, 5), 16) + parseInt(hex.slice(5, 7), 16);
    const design = getRingsCoverDesign({ seed: 's', musicalKey: 'G major', tempoBpm: 120 });
    expect(brightness(design.rings[design.rings.length - 1].color)).toBeGreaterThan(brightness(design.rings[0].color));
    expect(getRingsCoverDesign({ seed: 's', musicalKey: 'C major' }).rings[2].color).not.toBe(getRingsCoverDesign({ seed: 's', musicalKey: 'F♯ major' }).rings[2].color);
  });
});

describe('getBarsCoverDesign', () => {
  it('is stable, inside the canvas, with the tallest bar as the accent', () => {
    const input = { seed: 'idea-2', musicalKey: 'D major', tempoBpm: 120 };
    const design = getBarsCoverDesign(input);
    expect(getBarsCoverDesign(input)).toEqual(design);
    const heights = design.shapes.map((shape) => (shape.kind === 'rect' ? shape.height : 0));
    expect(heights[design.accentIndex]).toBe(Math.max(...heights));
    for (const shape of design.shapes) {
      if (shape.kind !== 'rect') throw new Error('bars are rects');
      expect(shape.x).toBeGreaterThanOrEqual(0);
      expect(shape.x + shape.width).toBeLessThanOrEqual(100);
      expect(shape.y).toBeGreaterThanOrEqual(0);
      expect(shape.y + shape.height).toBeLessThanOrEqual(100);
    }
  });

  it('has more bars for faster songs', () => {
    expect(getBarsCoverDesign({ seed: 'x', tempoBpm: 170 }).shapes.length).toBeGreaterThan(getBarsCoverDesign({ seed: 'x', tempoBpm: 70 }).shapes.length);
  });
});

describe('getBlocksCoverDesign', () => {
  it('is stable and uses a bigger grid for faster songs', () => {
    const input = { seed: 'idea-3', musicalKey: 'A minor', tempoBpm: 90 };
    expect(getBlocksCoverDesign(input)).toEqual(getBlocksCoverDesign(input));
    const tiles = (tempoBpm: number) => getBlocksCoverDesign({ seed: 'x', tempoBpm }).shapes.filter((shape) => shape.kind === 'rect').length;
    expect(tiles(90)).toBe(9);
    expect(tiles(130)).toBe(16);
  });

  it('puts the accent on a figure, not a tile, and differs between ideas', () => {
    const design = getBlocksCoverDesign({ seed: 'y', musicalKey: 'C major' });
    expect(design.shapes[design.accentIndex].kind).not.toBe('rect');
    const covers = new Set(['a', 'b', 'c', 'd'].map((seed) => JSON.stringify(getBlocksCoverDesign({ seed }))));
    expect(covers.size).toBe(4);
  });
});

describe('hashString', () => {
  it('is stable and unsigned', () => {
    expect(hashString('sediment')).toBe(hashString('sediment'));
    expect(hashString('sediment')).toBeGreaterThanOrEqual(0);
  });
});
