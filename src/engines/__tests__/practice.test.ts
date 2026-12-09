/**
 * engines/__tests__/practice.test.ts
 *
 * Speed vs pitch, and the A–B loop.
 */

import {
  advanceLoopPoints,
  formatSemitones,
  formatSpeed,
  getLoopButtonLabel,
  getPracticeRate,
  MIN_LOOP_SECONDS,
  NO_LOOP,
  PLAYBACK_SPEEDS,
  shouldJumpToLoopStart,
} from '@/engines/practice';

describe('getPracticeRate', () => {
  it('keeps pitch when only the speed changes', () => {
    expect(getPracticeRate(0.75, 0)).toEqual({ rate: 0.75, keepsPitch: true });
  });

  it('shifts like a tape machine for semitones, an octave doubling the rate', () => {
    expect(getPracticeRate(1, 12).rate).toBeCloseTo(2);
    expect(getPracticeRate(0.5, -1)).toEqual({ rate: Math.pow(2, -1 / 12), keepsPitch: false });
  });

  it('offers normal speed among the playback speeds and names it', () => {
    expect(PLAYBACK_SPEEDS).toContain(1);
    expect(formatSpeed(1)).toBe('Normal');
    expect(formatSpeed(0.75)).toBe('0.75×');
  });

  it('formats semitones', () => {
    expect(formatSemitones(2)).toBe('+2');
    expect(formatSemitones(-1)).toBe('−1');
    expect(formatSemitones(0)).toBe('0');
  });
});

describe('A–B loop', () => {
  it('sets A, then B, then clears', () => {
    const withStart = advanceLoopPoints(NO_LOOP, 10);
    expect(withStart).toEqual({ startSeconds: 10, endSeconds: null });
    expect(getLoopButtonLabel(withStart)).toBe('Set B');
    const withEnd = advanceLoopPoints(withStart, 18);
    expect(withEnd).toEqual({ startSeconds: 10, endSeconds: 18 });
    expect(getLoopButtonLabel(withEnd)).toBe('A–B on');
    expect(advanceLoopPoints(withEnd, 20)).toEqual(NO_LOOP);
  });

  it('never makes B earlier than A plus the minimum length', () => {
    expect(advanceLoopPoints({ startSeconds: 10, endSeconds: null }, 5).endSeconds).toBe(10 + MIN_LOOP_SECONDS);
  });

  it('jumps back only once past B', () => {
    const loop = { startSeconds: 10, endSeconds: 18 };
    expect(shouldJumpToLoopStart(loop, 17.9)).toBe(false);
    expect(shouldJumpToLoopStart(loop, 18)).toBe(true);
    expect(shouldJumpToLoopStart({ startSeconds: 10, endSeconds: null }, 50)).toBe(false);
  });
});
