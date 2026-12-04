/**
 * core/ids.ts
 *
 * ULID-style identifiers: 10 chars of timestamp + 16 chars of randomness,
 * Crockford base32. They sort by creation time, which keeps lists and
 * backups naturally ordered and makes merge-on-restore safe (same id = same idea).
 */

import { defaultRandom, type RandomSource } from './random';

/** Crockford base32 alphabet (no I, L, O, U to avoid confusion). */
const ULID_ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
const TIME_LENGTH = 10;
const RANDOM_LENGTH = 16;

/**
 * Creates a new ULID.
 * @param nowMs  creation time in epoch ms (defaults to the current time)
 * @param random random source (seedable in tests)
 */
export function createId(nowMs: number = Date.now(), random: RandomSource = defaultRandom): string {
  let timePart = '';
  let remainingTime = Math.floor(nowMs);
  // Encode the timestamp from the least significant character backwards.
  for (let index = 0; index < TIME_LENGTH; index++) {
    timePart = ULID_ALPHABET[remainingTime % 32] + timePart;
    remainingTime = Math.floor(remainingTime / 32);
  }

  let randomPart = '';
  for (let index = 0; index < RANDOM_LENGTH; index++) {
    randomPart += ULID_ALPHABET[Math.floor(random() * 32)];
  }
  return timePart + randomPart;
}
