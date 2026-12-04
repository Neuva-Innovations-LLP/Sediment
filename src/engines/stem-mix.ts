/**
 * engines/stem-mix.ts
 *
 * The rules of the stem mixer, kept pure so they're unit-tested:
 * - which tracks are audible given mute and solo (a mixing desk's rules),
 * - when a track has drifted far enough from the master to be re-synced.
 *
 * Stems are the separate tracks of a song (vocals, drums, bass…) exported from
 * a DAW. Sediment plays them together; it does not split a mixed file.
 */

/** Seek a stem back into line once it is this far from the master track. */
export const STEM_DRIFT_TOLERANCE_MS = 80;

/** How often the mixer checks for drift while playing. */
export const STEM_SYNC_INTERVAL_MS = 1000;

/** A track's mixer controls. */
export interface StemChannel {
  stemId: string;
  isMuted: boolean;
  isSoloed: boolean;
  /** Fader level, 0 to 1. */
  level: number;
}

/**
 * Volume each track should play at.
 * If any track is soloed, only soloed tracks are heard (solo beats mute).
 * Otherwise every unmuted track is heard at its level.
 */
export function getStemVolumes(channels: readonly StemChannel[]): Map<string, number> {
  const hasSolo = channels.some((channel) => channel.isSoloed);
  const volumes = new Map<string, number>();
  for (const channel of channels) {
    const isAudible = hasSolo ? channel.isSoloed : !channel.isMuted;
    volumes.set(channel.stemId, isAudible ? clampLevel(channel.level) : 0);
  }
  return volumes;
}

/** True if a track's position is far enough from the master's to seek it. */
export function shouldResyncStem(masterPositionMs: number, stemPositionMs: number, stemDurationMs: number | null): boolean {
  // A shorter stem that has finished is left alone rather than restarted.
  if (stemDurationMs !== null && masterPositionMs >= stemDurationMs) return false;
  return Math.abs(masterPositionMs - stemPositionMs) > STEM_DRIFT_TOLERANCE_MS;
}

/** The longest track decides how long the song is. */
export function getMixDurationMs(stemDurationsMs: readonly (number | null)[]): number | null {
  const knownDurations = stemDurationsMs.filter((durationMs): durationMs is number => durationMs !== null);
  return knownDurations.length > 0 ? Math.max(...knownDurations) : null;
}

function clampLevel(level: number): number {
  return Math.min(1, Math.max(0, level));
}
