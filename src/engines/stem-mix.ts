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

// ── Stems in the music player (0.1.2) ────────────────────────────────

/**
 * Which of a song's stems are heard in Now Playing. While this is null the
 * player plays the song's own (mixed) file; once a stem is switched off it
 * plays the stems instead, each on or off.
 */
export interface PlayerStemMix {
  /** The queue track the mix belongs to; it ends when another track plays. */
  trackId: string;
  /** Stems heard, in the song's stem order. */
  enabledStemIds: string[];
}

/**
 * The mix after tapping a stem's button. Every stem starts audible (that is
 * what the mixed file sounds like), so the first tap switches to the stems
 * with the tapped one off; later taps switch one on or off.
 */
export function toggleStemInMix(currentMix: PlayerStemMix | null, trackId: string, allStemIds: readonly string[], stemId: string): PlayerStemMix {
  const enabledStemIds = currentMix && currentMix.trackId === trackId ? currentMix.enabledStemIds : allStemIds;
  const isOn = enabledStemIds.includes(stemId);
  const nextEnabled = allStemIds.filter((candidateId) => (candidateId === stemId ? !isOn : enabledStemIds.includes(candidateId)));
  return { trackId, enabledStemIds: nextEnabled };
}

/** True if `stemId` is heard: always in the mixed file, else when switched on. */
export function isStemAudible(mix: PlayerStemMix | null, trackId: string, stemId: string): boolean {
  if (!mix || mix.trackId !== trackId) return true;
  return mix.enabledStemIds.includes(stemId);
}

/**
 * Short text for a stem's button: the first word of its name, at most 5
 * letters ("Lead vocals" → "Lead", "Instrumental" → "Instr"), or "S1", "S2"…
 */
export function getStemButtonLabel(label: string | null, stemIndex: number): string {
  const firstWord = label?.trim().split(/[\s_\-–—.]+/).find(Boolean) ?? '';
  if (!firstWord) return `S${stemIndex + 1}`;
  return firstWord.length <= 5 ? firstWord : firstWord.slice(0, 5);
}

/** Splits stems between the two sides of the cover: the first half left, the rest right. */
export function splitStemsForSides<Item>(stems: readonly Item[]): { left: Item[]; right: Item[] } {
  const leftCount = Math.ceil(stems.length / 2);
  return { left: stems.slice(0, leftCount), right: stems.slice(leftCount) };
}

/**
 * Where the main track is now, from its last reported position: reports come
 * a few times a second, so the time since then (at the playback speed) is
 * added while playing.
 */
export function estimatePositionSeconds(reportedSeconds: number, reportedAtMs: number, nowMs: number, isPlaying: boolean, playbackRate: number): number {
  if (!isPlaying) return reportedSeconds;
  return reportedSeconds + (Math.max(0, nowMs - reportedAtMs) / 1000) * playbackRate;
}
