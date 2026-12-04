/**
 * engines/practice.ts
 *
 * Rules for the practice tools on a song's page. Pure, so they're unit-tested.
 * - Speed slows a part down without changing its key.
 * - Pitch moves it up or down in semitones the way a tape machine does
 *   (varispeed): it gets faster as it goes higher. The phone's audio player
 *   can keep pitch while changing speed, but not the other way round.
 *   Speed and pitch are therefore one or the other, never both at once.
 * - A–B loop repeats a chosen section: first tap sets A, second sets B, third clears.
 */

/** Speeds offered, in the order the Speed button cycles through them. */
export const PRACTICE_SPEEDS = [1, 0.75, 0.5] as const;

/** Semitone shifts offered in the Pitch sheet. */
export const PRACTICE_SEMITONES = [-3, -2, -1, 0, 1, 2, 3] as const;

/** The shortest A–B loop, so a double tap can't make an empty loop. */
export const MIN_LOOP_SECONDS = 0.5;

/** Playback settings for the player. */
export interface PracticeRate {
  rate: number;
  keepsPitch: boolean;
}

/** What to send to the player for a speed or a semitone shift (semitones win when not 0). */
export function getPracticeRate(speed: number, semitones: number): PracticeRate {
  if (semitones !== 0) return { rate: Math.pow(2, semitones / 12), keepsPitch: false };
  return { rate: speed, keepsPitch: true };
}

/** "+2", "−1" or "0" for a semitone shift. */
export function formatSemitones(semitones: number): string {
  if (semitones > 0) return `+${semitones}`;
  if (semitones < 0) return `−${Math.abs(semitones)}`;
  return '0';
}

/** A–B loop points in seconds; null until set. */
export interface LoopPoints {
  startSeconds: number | null;
  endSeconds: number | null;
}

export const NO_LOOP: LoopPoints = { startSeconds: null, endSeconds: null };

/** The loop after one tap of the A–B button at `currentSeconds`. */
export function advanceLoopPoints(loopPoints: LoopPoints, currentSeconds: number): LoopPoints {
  if (loopPoints.startSeconds === null) return { startSeconds: currentSeconds, endSeconds: null };
  if (loopPoints.endSeconds === null) {
    return { startSeconds: loopPoints.startSeconds, endSeconds: Math.max(currentSeconds, loopPoints.startSeconds + MIN_LOOP_SECONDS) };
  }
  return NO_LOOP;
}

/** True when playback has passed B and should jump back to A. */
export function shouldJumpToLoopStart(loopPoints: LoopPoints, currentSeconds: number): boolean {
  return loopPoints.startSeconds !== null && loopPoints.endSeconds !== null && currentSeconds >= loopPoints.endSeconds;
}

/** Label for the A–B button in each state. */
export function getLoopButtonLabel(loopPoints: LoopPoints): string {
  if (loopPoints.startSeconds === null) return 'A–B';
  if (loopPoints.endSeconds === null) return 'Set B';
  return 'A–B on';
}
