/**
 * engines/volume-fade.ts
 *
 * The volume curve used when the music player starts, pauses, skips or seeks,
 * so a change of track doesn't click or cut off mid-note. Pure maths; the
 * timing loop lives in hooks/use-music-player.tsx.
 *
 * Equal-power (sine) curves: perceived loudness changes evenly, where a
 * straight line sounds like it drops suddenly at the end.
 */

/** Fade lengths in milliseconds. Short enough to feel instant, long enough to remove clicks. */
export const FADE_DURATIONS_MS = {
  /** Pressing play. */
  playIn: 220,
  /** Pressing pause. */
  pauseOut: 160,
  /** Out of the old track on a manual skip. */
  skipOut: 120,
  /** Into the new track after a skip. */
  skipIn: 200,
  /** Around a seek. */
  seekOut: 70,
  seekIn: 140,
  /** The sleep timer lets the music drift off instead of cutting it. */
  sleepOut: 4000,
} as const;

/** Time between volume updates while fading. */
export const FADE_STEP_MS = 16;

/**
 * Volume at `progress` (0 to 1) of a fade from `fromVolume` to `toVolume`.
 * Rising fades follow sin, falling fades follow cos, both over a quarter turn.
 */
export function getFadeVolume(progress: number, fromVolume: number, toVolume: number): number {
  const clampedProgress = Math.min(Math.max(progress, 0), 1);
  const curve = Math.sin((clampedProgress * Math.PI) / 2);
  return fromVolume + (toVolume - fromVolume) * (toVolume >= fromVolume ? curve : 1 - Math.cos((clampedProgress * Math.PI) / 2));
}
