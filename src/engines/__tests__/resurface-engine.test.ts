/**
 * Tests for engines/resurface-engine.ts: eligibility, scoring, weighted picking
 * and the effect of every decision.
 */

import {
  DAY_MS,
  FIRST_TIDE_DELAY_MS,
  IGNORED_RETRY_MS,
  INTERVAL_LADDER_MS,
  RELEASE_RETENTION_MS,
  WORKBENCH_CAPACITY,
} from '@/core/constants';
import { createSeededRandom } from '@/core/random';
import {
  applyDecision,
  getDivePool,
  getExpiredReleasedFragments,
  getIntervalForSinkLevel,
  getRestorePatch,
  getReturnToSinkPatch,
  getShownPatch,
  isEligibleForTide,
  pickDiveFragments,
  pickTideFragment,
  pickWeighted,
  scoreFragment,
} from '@/engines/resurface-engine';
import { makeFragment } from '@/test-utils/fragment-factory';

const NOW_MS = 400 * DAY_MS;

describe('isEligibleForTide', () => {
  it('accepts a sinking fragment whose next surface time has passed', () => {
    const fragment = makeFragment({ nextSurfaceAt: NOW_MS - 1 });
    expect(isEligibleForTide(fragment, { nowMs: NOW_MS, isFirstResurface: false })).toBe(true);
  });

  it('rejects a fragment that is not due yet', () => {
    const fragment = makeFragment({ createdAt: NOW_MS - 5 * DAY_MS, nextSurfaceAt: NOW_MS + DAY_MS });
    expect(isEligibleForTide(fragment, { nowMs: NOW_MS, isFirstResurface: false })).toBe(false);
  });

  it('rejects workbench and released fragments even when due', () => {
    const context = { nowMs: NOW_MS, isFirstResurface: false };
    expect(isEligibleForTide(makeFragment({ state: 'workbench', nextSurfaceAt: 0 }), context)).toBe(false);
    expect(isEligibleForTide(makeFragment({ state: 'released', nextSurfaceAt: 0 }), context)).toBe(false);
  });

  it('applies the onboarding exception: 3-day-old ideas count before the first resurfacing', () => {
    const fragment = makeFragment({ createdAt: NOW_MS - FIRST_TIDE_DELAY_MS, nextSurfaceAt: NOW_MS + 10 * DAY_MS });
    expect(isEligibleForTide(fragment, { nowMs: NOW_MS, isFirstResurface: true })).toBe(true);
    expect(isEligibleForTide(fragment, { nowMs: NOW_MS, isFirstResurface: false })).toBe(false);
  });
});

describe('getDivePool', () => {
  it('falls back to recently-unseen, non-new sinking fragments when nothing is due', () => {
    const context = { nowMs: NOW_MS, isFirstResurface: false };
    const notDueButOld = makeFragment({ createdAt: NOW_MS - 10 * DAY_MS, nextSurfaceAt: NOW_MS + DAY_MS });
    const brandNew = makeFragment({ createdAt: NOW_MS - DAY_MS, nextSurfaceAt: NOW_MS + 20 * DAY_MS });
    const seenYesterday = makeFragment({
      createdAt: NOW_MS - 50 * DAY_MS,
      nextSurfaceAt: NOW_MS + DAY_MS,
      lastSurfacedAt: NOW_MS - DAY_MS,
    });
    expect(getDivePool([notDueButOld, brandNew, seenYesterday], context)).toEqual([notDueButOld]);
  });

  it('uses the due pool when it is not empty', () => {
    const context = { nowMs: NOW_MS, isFirstResurface: false };
    const due = makeFragment({ nextSurfaceAt: NOW_MS - 1 });
    const notDueButOld = makeFragment({ createdAt: NOW_MS - 10 * DAY_MS, nextSurfaceAt: NOW_MS + DAY_MS });
    expect(getDivePool([due, notDueButOld], context)).toEqual([due]);
  });
});

describe('scoreFragment', () => {
  it('prefers older fragments', () => {
    const young = makeFragment({ createdAt: NOW_MS - 30 * DAY_MS });
    const old = makeFragment({ createdAt: NOW_MS - 300 * DAY_MS });
    expect(scoreFragment(old, NOW_MS)).toBeGreaterThan(scoreFragment(young, NOW_MS));
  });

  it('doubles the score of never-seen fragments', () => {
    const unseen = makeFragment({ createdAt: NOW_MS - 100 * DAY_MS, surfaceCount: 0 });
    const seen = makeFragment({ createdAt: NOW_MS - 100 * DAY_MS, surfaceCount: 2 });
    expect(scoreFragment(unseen, NOW_MS)).toBeCloseTo(scoreFragment(seen, NOW_MS) * 2);
  });

  it('down-weights accidental taps under 2 seconds', () => {
    const accidental = makeFragment({ createdAt: NOW_MS - 100 * DAY_MS, durationMs: 800 });
    const normal = makeFragment({ createdAt: NOW_MS - 100 * DAY_MS, durationMs: 9000 });
    expect(scoreFragment(accidental, NOW_MS)).toBeCloseTo(scoreFragment(normal, NOW_MS) * 0.3);
  });

  it('is always positive, even for a brand-new fragment', () => {
    expect(scoreFragment(makeFragment({ createdAt: NOW_MS }), NOW_MS)).toBeGreaterThan(0);
  });
});

describe('pickWeighted', () => {
  it('returns null for an empty pool', () => {
    expect(pickWeighted([], NOW_MS, createSeededRandom(1))).toBeNull();
  });

  it('is deterministic for a given seed', () => {
    const pool = [10, 50, 200, 350].map((ageDays) => makeFragment({ createdAt: NOW_MS - ageDays * DAY_MS }));
    const firstRun = pickWeighted(pool, NOW_MS, createSeededRandom(42));
    const secondRun = pickWeighted(pool, NOW_MS, createSeededRandom(42));
    expect(firstRun?.fragment.id).toBe(secondRun?.fragment.id);
  });

  it('returns a propensity equal to score / total score', () => {
    const pool = [makeFragment({ createdAt: NOW_MS - 60 * DAY_MS }), makeFragment({ createdAt: NOW_MS - 90 * DAY_MS })];
    const totalScore = pool.reduce((sum, fragment) => sum + scoreFragment(fragment, NOW_MS), 0);
    const pick = pickWeighted(pool, NOW_MS, createSeededRandom(7));
    expect(pick).not.toBeNull();
    expect(pick!.propensity).toBeCloseTo(pick!.score / totalScore);
  });

  it('picks roughly in proportion to score over many draws', () => {
    const highScore = makeFragment({ createdAt: NOW_MS - 365 * DAY_MS });
    const lowScore = makeFragment({ createdAt: NOW_MS - 365 * DAY_MS, durationMs: 500 }); // ×0.3
    const random = createSeededRandom(123);
    let highPickCount = 0;
    const drawCount = 5000;
    for (let draw = 0; draw < drawCount; draw++) {
      if (pickWeighted([highScore, lowScore], NOW_MS, random)!.fragment === highScore) highPickCount++;
    }
    // Expected share: 1 / (1 + 0.3) ≈ 0.769
    expect(highPickCount / drawCount).toBeGreaterThan(0.73);
    expect(highPickCount / drawCount).toBeLessThan(0.81);
  });
});

describe('pickTideFragment / pickDiveFragments', () => {
  it('returns null when nothing is eligible for the Tide', () => {
    const fragment = makeFragment({ createdAt: NOW_MS, nextSurfaceAt: NOW_MS + DAY_MS });
    expect(pickTideFragment([fragment], { nowMs: NOW_MS, isFirstResurface: false }, createSeededRandom(1))).toBeNull();
  });

  it('never repeats a fragment within one Dive', () => {
    const fragments = [1, 2, 3, 4].map(() => makeFragment({ nextSurfaceAt: 0 }));
    const picks = pickDiveFragments(fragments, { nowMs: NOW_MS, isFirstResurface: false }, 3, createSeededRandom(9));
    expect(picks).toHaveLength(3);
    expect(new Set(picks.map((pick) => pick.fragment.id)).size).toBe(3);
  });

  it('returns fewer picks when the pool is small', () => {
    const fragments = [makeFragment({ nextSurfaceAt: 0 })];
    const picks = pickDiveFragments(fragments, { nowMs: NOW_MS, isFirstResurface: false }, 3, createSeededRandom(9));
    expect(picks).toHaveLength(1);
  });
});

describe('decisions', () => {
  it('releases the original on combine, even with a full Workbench (it joins another idea)', () => {
    expect(applyDecision(makeFragment(), 'combine', NOW_MS, WORKBENCH_CAPACITY)).toEqual({
      isAllowed: true,
      patch: { state: 'released', releasedAt: NOW_MS },
    });
  });

  it('showing a card schedules a no-penalty retry in a week', () => {
    const fragment = makeFragment({ surfaceCount: 1 });
    expect(getShownPatch(fragment, NOW_MS)).toEqual({
      lastSurfacedAt: NOW_MS,
      surfaceCount: 2,
      nextSurfaceAt: NOW_MS + IGNORED_RETRY_MS,
    });
  });

  it('rescue moves to the workbench when there is room', () => {
    const outcome = applyDecision(makeFragment(), 'rescue', NOW_MS, WORKBENCH_CAPACITY - 1);
    expect(outcome).toEqual({ isAllowed: true, patch: { state: 'workbench', lastTouchedAt: NOW_MS } });
  });

  it('rescue is refused when the workbench is full', () => {
    expect(applyDecision(makeFragment(), 'rescue', NOW_MS, WORKBENCH_CAPACITY)).toEqual({
      isAllowed: false,
      reason: 'workbench_full',
    });
  });

  it('let_sink climbs the interval ladder', () => {
    const outcome = applyDecision(makeFragment({ sinkLevel: 0 }), 'let_sink', NOW_MS, 0);
    expect(outcome).toEqual({
      isAllowed: true,
      patch: { state: 'sinking', sinkLevel: 1, nextSurfaceAt: NOW_MS + INTERVAL_LADDER_MS[1] },
    });
  });

  it('the interval stays at the last ladder step', () => {
    expect(getIntervalForSinkLevel(99)).toBe(INTERVAL_LADDER_MS[INTERVAL_LADDER_MS.length - 1]);
    expect(getIntervalForSinkLevel(-3)).toBe(INTERVAL_LADDER_MS[0]);
  });

  it('release soft-deletes with a timestamp', () => {
    expect(applyDecision(makeFragment(), 'release', NOW_MS, 0)).toEqual({
      isAllowed: true,
      patch: { state: 'released', releasedAt: NOW_MS },
    });
  });

  it('return-to-sink and restore schedule from now at the current ladder step', () => {
    const fragment = makeFragment({ sinkLevel: 2, state: 'workbench' });
    expect(getReturnToSinkPatch(fragment, NOW_MS).nextSurfaceAt).toBe(NOW_MS + INTERVAL_LADDER_MS[2]);
    expect(getRestorePatch(fragment, NOW_MS)).toEqual({
      state: 'sinking',
      releasedAt: null,
      nextSurfaceAt: NOW_MS + INTERVAL_LADDER_MS[2],
    });
  });

  it('finds released fragments past the retention period', () => {
    const expired = makeFragment({ state: 'released', releasedAt: NOW_MS - RELEASE_RETENTION_MS });
    const recent = makeFragment({ state: 'released', releasedAt: NOW_MS - DAY_MS });
    const sinking = makeFragment();
    expect(getExpiredReleasedFragments([expired, recent, sinking], NOW_MS)).toEqual([expired]);
  });
});
