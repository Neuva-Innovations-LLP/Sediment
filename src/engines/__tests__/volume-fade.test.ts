/**
 * engines/__tests__/volume-fade.test.ts
 *
 * Fade curves start and end where they should and move one way only.
 */

import { getFadeVolume } from '@/engines/volume-fade';

describe('getFadeVolume', () => {
  it('starts at the start volume and ends at the target', () => {
    expect(getFadeVolume(0, 0, 1)).toBe(0);
    expect(getFadeVolume(1, 0, 1)).toBeCloseTo(1);
    expect(getFadeVolume(0, 1, 0)).toBe(1);
    expect(getFadeVolume(1, 1, 0)).toBeCloseTo(0);
  });

  it('rises quickly at first (equal power) and never overshoots', () => {
    expect(getFadeVolume(0.5, 0, 1)).toBeGreaterThan(0.6);
    let previousVolume = 0;
    for (let step = 0; step <= 20; step += 1) {
      const volume = getFadeVolume(step / 20, 0, 1);
      expect(volume).toBeGreaterThanOrEqual(previousVolume);
      expect(volume).toBeLessThanOrEqual(1);
      previousVolume = volume;
    }
  });

  it('falls one way and clamps progress outside 0–1', () => {
    let previousVolume = 1;
    for (let step = 0; step <= 20; step += 1) {
      const volume = getFadeVolume(step / 20, 1, 0);
      expect(volume).toBeLessThanOrEqual(previousVolume);
      previousVolume = volume;
    }
    expect(getFadeVolume(-1, 0.2, 0.8)).toBe(0.2);
    expect(getFadeVolume(2, 0.2, 0.8)).toBeCloseTo(0.8);
  });
});
