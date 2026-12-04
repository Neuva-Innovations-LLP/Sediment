/**
 * core/random.ts
 *
 * A tiny abstraction over randomness so engines can be tested deterministically.
 * Production uses Math.random; tests use a seeded Mulberry32 generator.
 */

/** Returns a float in [0, 1), like Math.random. */
export type RandomSource = () => number;

/** The default random source used by the app. */
export const defaultRandom: RandomSource = Math.random;

/**
 * Creates a seeded pseudo-random generator (Mulberry32).
 * Same seed → same sequence, which makes engine tests repeatable.
 * Not cryptographically secure; only used for picking ideas.
 */
export function createSeededRandom(seed: number): RandomSource {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
