/**
 * engines/resurface-engine.ts
 *
 * The heart of Sediment: chooses which forgotten fragment comes back up, and
 * works out what each user decision does to that fragment.
 *
 * v1 uses fixed, hand-tuned weights (PRODUCT_PLAN §8.3). Every pick returns its
 * score and propensity so the caller can log an Impression; that history is what
 * the future on-device Taste Engine (RECOMMENDATION_ENGINE.md) will learn from.
 *
 * Pure functions only: time and randomness are injected.
 */

import {
  ACCIDENTAL_RECORDING_MS,
  DAY_MS,
  DIVE_RECENT_COOLDOWN_MS,
  FIRST_SURFACE_DELAY_MS,
  FIRST_TIDE_DELAY_MS,
  IGNORED_RETRY_MS,
  RELEASE_RETENTION_MS,
  INTERVAL_LADDER_MS,
  WORKBENCH_CAPACITY,
} from '@/core/constants';
import type { RandomSource } from '@/core/random';
import type { Fragment, ResurfaceDecision } from '@/core/types';

/** A fragment chosen to resurface, with the numbers needed to log the impression. */
export interface ResurfacePick {
  fragment: Fragment;
  /** Weight the scorer gave this fragment. */
  score: number;
  /** Probability this fragment was picked from the pool (score / total score). */
  propensity: number;
}

/** Context the engine needs about the user's history. */
export interface ResurfaceContext {
  nowMs: number;
  /** True until the user has seen at least one resurfaced card (onboarding exception). */
  isFirstResurface: boolean;
}

/** Changes to apply to a fragment after a decision. Only the listed fields change. */
export type FragmentPatch = Partial<
  Pick<Fragment, 'state' | 'sinkLevel' | 'nextSurfaceAt' | 'lastSurfacedAt' | 'surfaceCount' | 'releasedAt' | 'lastTouchedAt'>
>;

/** Result of applying a decision: either a patch to save, or a reason it isn't allowed. */
export type DecisionOutcome =
  | { isAllowed: true; patch: FragmentPatch }
  | { isAllowed: false; reason: 'workbench_full' };

// ---------------------------------------------------------------------------
// Eligibility
// ---------------------------------------------------------------------------

/**
 * Is this fragment allowed to resurface right now (Tide rules)?
 * Normally: it's sinking and its next_surface_at has passed.
 * Onboarding: before the very first resurfacing, anything older than 3 days counts,
 * so a new user gets their first "it came back!" moment in week one.
 */
export function isEligibleForTide(fragment: Fragment, context: ResurfaceContext): boolean {
  if (fragment.state !== 'sinking') return false;
  if (fragment.nextSurfaceAt <= context.nowMs) return true;
  if (context.isFirstResurface && context.nowMs - fragment.createdAt >= FIRST_TIDE_DELAY_MS) return true;
  return false;
}

/**
 * Dive is on demand, so it is more generous: if nothing is formally eligible it
 * falls back to any sinking fragment that wasn't shown in the last week and
 * isn't brand new (still on the Surface).
 */
export function getDivePool(fragments: readonly Fragment[], context: ResurfaceContext): Fragment[] {
  const tidePool = fragments.filter((fragment) => isEligibleForTide(fragment, context));
  if (tidePool.length > 0) return tidePool;

  return fragments.filter(
    (fragment) =>
      fragment.state === 'sinking' &&
      context.nowMs - fragment.createdAt >= FIRST_TIDE_DELAY_MS &&
      (fragment.lastSurfacedAt === null || context.nowMs - fragment.lastSurfacedAt >= DIVE_RECENT_COOLDOWN_MS)
  );
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

/**
 * Fixed-weight score (higher = more likely to be picked). Always > 0.
 *
 *   × 2.0  never resurfaced before        (unseen ideas first)
 *   × log(1 + ageDays / 30)               (older ideas are more surprising)
 *   × 1.2  has audio                      (hums are the core of the product)
 *   × 0.3  recording under 2 s            (probably an accidental tap)
 */
export function scoreFragment(fragment: Fragment, nowMs: number): number {
  const ageDays = Math.max(0, nowMs - fragment.createdAt) / DAY_MS;
  // Floor of 0.05 so a very young fragment still has a (small) chance when it's eligible.
  let score = Math.max(0.05, Math.log(1 + ageDays / 30));
  if (fragment.surfaceCount === 0) score *= 2.0;
  if (fragment.audioPath !== null) score *= 1.2;
  if (fragment.durationMs !== null && fragment.durationMs < ACCIDENTAL_RECORDING_MS) score *= 0.3;
  return score;
}

/**
 * Picks one fragment from `pool` with probability proportional to its score.
 * Returns null for an empty pool.
 */
export function pickWeighted(pool: readonly Fragment[], nowMs: number, random: RandomSource): ResurfacePick | null {
  if (pool.length === 0) return null;

  const scores = pool.map((fragment) => scoreFragment(fragment, nowMs));
  const totalScore = scores.reduce((sum, score) => sum + score, 0);

  // Walk the cumulative distribution until we pass the random target.
  const target = random() * totalScore;
  let cumulativeScore = 0;
  for (let index = 0; index < pool.length; index++) {
    cumulativeScore += scores[index];
    if (target < cumulativeScore) {
      return { fragment: pool[index], score: scores[index], propensity: scores[index] / totalScore };
    }
  }
  // Floating-point edge case: target landed exactly on the total. Return the last item.
  const lastIndex = pool.length - 1;
  return { fragment: pool[lastIndex], score: scores[lastIndex], propensity: scores[lastIndex] / totalScore };
}

/** Picks the single fragment for today's Tide, or null if nothing is eligible. */
export function pickTideFragment(
  fragments: readonly Fragment[],
  context: ResurfaceContext,
  random: RandomSource
): ResurfacePick | null {
  const pool = fragments.filter((fragment) => isEligibleForTide(fragment, context));
  return pickWeighted(pool, context.nowMs, random);
}

/**
 * Picks up to `count` different fragments for a Dive (no repeats within one Dive).
 * Each pick's propensity is relative to the pool remaining at that step.
 */
export function pickDiveFragments(
  fragments: readonly Fragment[],
  context: ResurfaceContext,
  count: number,
  random: RandomSource
): ResurfacePick[] {
  const remainingPool = [...getDivePool(fragments, context)];
  const picks: ResurfacePick[] = [];
  while (picks.length < count && remainingPool.length > 0) {
    const pick = pickWeighted(remainingPool, context.nowMs, random);
    if (pick === null) break;
    picks.push(pick);
    remainingPool.splice(remainingPool.indexOf(pick.fragment), 1);
  }
  return picks;
}

// ---------------------------------------------------------------------------
// Effects of showing a card and of each decision
// ---------------------------------------------------------------------------

/**
 * Applied the moment a card is shown, before any decision.
 * If the user walks away without deciding, the fragment simply comes back in a week.
 */
export function getShownPatch(fragment: Fragment, nowMs: number): FragmentPatch {
  return {
    lastSurfacedAt: nowMs,
    surfaceCount: fragment.surfaceCount + 1,
    nextSurfaceAt: nowMs + IGNORED_RETRY_MS,
  };
}

/** Returns the wait before the next resurfacing for a given sink level (stays at the last step). */
export function getIntervalForSinkLevel(sinkLevel: number): number {
  const ladderIndex = Math.min(Math.max(0, sinkLevel), INTERVAL_LADDER_MS.length - 1);
  return INTERVAL_LADDER_MS[ladderIndex];
}

/**
 * Works out what a decision does to a fragment.
 * - rescue   → moves to the Workbench (refused if the Workbench is full)
 * - let_sink → back down for longer: the next ladder step
 * - combine  → the idea joins another one (engines/combine.ts copies its files and
 *              words across); the original is released, restorable like any release
 * - release  → soft-deleted; restorable until the retention period ends
 *
 * @param workbenchCount how many fragments are on the Workbench right now
 */
export function applyDecision(
  fragment: Fragment,
  decision: ResurfaceDecision,
  nowMs: number,
  workbenchCount: number
): DecisionOutcome {
  switch (decision) {
    case 'rescue': {
      if (fragment.state !== 'workbench' && workbenchCount >= WORKBENCH_CAPACITY) {
        return { isAllowed: false, reason: 'workbench_full' };
      }
      return { isAllowed: true, patch: { state: 'workbench', lastTouchedAt: nowMs } };
    }
    case 'let_sink': {
      // The interval is measured from the moment the user said "not now".
      const nextSinkLevel = fragment.sinkLevel + 1;
      return {
        isAllowed: true,
        patch: {
          state: 'sinking',
          sinkLevel: nextSinkLevel,
          nextSurfaceAt: nowMs + getIntervalForSinkLevel(nextSinkLevel),
        },
      };
    }
    case 'combine':
    case 'release': {
      return { isAllowed: true, patch: { state: 'released', releasedAt: nowMs } };
    }
  }
}

/**
 * Sends a Workbench fragment back into the Sink (user tapped "Sink it" on the Workbench).
 * It restarts at its current ladder step, measured from now.
 */
export function getReturnToSinkPatch(fragment: Fragment, nowMs: number): FragmentPatch {
  return {
    state: 'sinking',
    nextSurfaceAt: nowMs + getIntervalForSinkLevel(fragment.sinkLevel),
    lastTouchedAt: nowMs,
  };
}

/** Restores a released fragment into the Sink as if it had just been let go. */
export function getRestorePatch(fragment: Fragment, nowMs: number): FragmentPatch {
  return {
    state: 'sinking',
    releasedAt: null,
    nextSurfaceAt: nowMs + getIntervalForSinkLevel(fragment.sinkLevel),
  };
}

/** Default next_surface_at for a brand-new fragment. */
export function getInitialNextSurfaceAt(createdAt: number): number {
  return createdAt + FIRST_SURFACE_DELAY_MS;
}

/**
 * Released fragments whose 30-day grace period is over; the caller deletes
 * them (rows + audio files) for good.
 */
export function getExpiredReleasedFragments(fragments: readonly Fragment[], nowMs: number): Fragment[] {
  return fragments.filter(
    (fragment) =>
      fragment.state === 'released' && fragment.releasedAt !== null && nowMs - fragment.releasedAt >= RELEASE_RETENTION_MS
  );
}
