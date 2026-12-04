/**
 * Tests for engines/sink-engine.ts: layer boundaries and counts.
 */

import { DAY_MS } from '@/core/constants';
import { countFragmentsByLayer, getSinkLayer, getVisibleSurfaceFragments } from '@/engines/sink-engine';
import { makeFragment } from '@/test-utils/fragment-factory';

const NOW_MS = 1000 * DAY_MS;

describe('getSinkLayer', () => {
  it.each([
    [0, 'surface'],
    [3 * DAY_MS - 1, 'surface'],
    [3 * DAY_MS, 'shallows'],
    [21 * DAY_MS - 1, 'shallows'],
    [21 * DAY_MS, 'deep'],
    [180 * DAY_MS - 1, 'deep'],
    [180 * DAY_MS, 'abyss'],
    [900 * DAY_MS, 'abyss'],
  ])('a fragment aged %d ms is in the %s', (ageMs, expectedLayer) => {
    expect(getSinkLayer(NOW_MS - ageMs, NOW_MS)).toBe(expectedLayer);
  });

  it('treats a future creation time (clock skew) as the surface', () => {
    expect(getSinkLayer(NOW_MS + DAY_MS, NOW_MS)).toBe('surface');
  });
});

describe('countFragmentsByLayer', () => {
  it('counts only sinking fragments', () => {
    const fragments = [
      makeFragment({ createdAt: NOW_MS - DAY_MS }),
      makeFragment({ createdAt: NOW_MS - 10 * DAY_MS }),
      makeFragment({ createdAt: NOW_MS - 10 * DAY_MS }),
      makeFragment({ createdAt: NOW_MS - 400 * DAY_MS }),
      makeFragment({ createdAt: NOW_MS - 400 * DAY_MS, state: 'workbench' }),
      makeFragment({ createdAt: NOW_MS - 400 * DAY_MS, state: 'released' }),
    ];
    expect(countFragmentsByLayer(fragments, NOW_MS)).toEqual({ surface: 1, shallows: 2, deep: 0, abyss: 1 });
  });
});

describe('getVisibleSurfaceFragments', () => {
  it('returns surface fragments newest first and hides deeper ones', () => {
    const older = makeFragment({ createdAt: NOW_MS - 2 * DAY_MS });
    const newer = makeFragment({ createdAt: NOW_MS - DAY_MS });
    const deep = makeFragment({ createdAt: NOW_MS - 30 * DAY_MS });
    expect(getVisibleSurfaceFragments([older, deep, newer], NOW_MS)).toEqual([newer, older]);
  });
});
