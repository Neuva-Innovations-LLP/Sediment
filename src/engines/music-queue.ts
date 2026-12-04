/**
 * engines/music-queue.ts
 *
 * What the music player plays: tracks, the song library, shuffle and repeat.
 * Pure, so it's unit-tested. The player itself is hooks/use-music-player.tsx.
 *
 * "Songs" in the Library are ideas the user has given a title. Untitled hums
 * stay in the Sink, out of sight, as the product intends; naming an idea is
 * what turns it into a song in the Library.
 */

import { formatMusicalDetails } from '@/core/musical-details';
import type { Fragment } from '@/core/types';

import type { ListenTrack } from './listen-queue';
import type { PlaylistEntry } from './playlist-order';

/** One audio track the music player can play. */
export interface MusicTrack {
  /** Unique within the queue. */
  trackId: string;
  fragmentId: string;
  title: string;
  /** Take name, or key and tempo; null when there's nothing to add. */
  subtitle: string | null;
  audioPath: string;
  durationMs: number | null;
  tempoBpm: number | null;
  /** Stored key ("A minor"), used to colour the generated cover. */
  musicalKey: string | null;
  lyrics: string | null;
}

/** Repeat modes, in the order the Repeat button cycles through them. */
export type RepeatMode = 'off' | 'all' | 'one';

const REPEAT_ORDER: RepeatMode[] = ['off', 'all', 'one'];

/** The next repeat mode after `repeatMode`. */
export function getNextRepeatMode(repeatMode: RepeatMode): RepeatMode {
  return REPEAT_ORDER[(REPEAT_ORDER.indexOf(repeatMode) + 1) % REPEAT_ORDER.length];
}

/** A subtitle from a take name and the idea's key and tempo. */
function makeSubtitle(takeName: string | null, fragment: Fragment): string | null {
  return [takeName, formatMusicalDetails(fragment.musicalKey, fragment.tempoBpm)].filter(Boolean).join(' · ') || null;
}

/** An idea's main recording as a track, or null if it has none. */
export function fragmentToTrack(fragment: Fragment): MusicTrack | null {
  if (!fragment.audioPath) return null;
  return {
    trackId: fragment.id,
    fragmentId: fragment.id,
    title: fragment.title ?? 'Untitled idea',
    subtitle: makeSubtitle(null, fragment),
    audioPath: fragment.audioPath,
    durationMs: fragment.durationMs,
    tempoBpm: fragment.tempoBpm,
    musicalKey: fragment.musicalKey,
    lyrics: fragment.body,
  };
}

/** A Listen-station track as a music track. */
export function listenTrackToMusicTrack(track: ListenTrack): MusicTrack {
  return {
    trackId: track.trackId,
    fragmentId: track.fragment.id,
    title: track.fragment.title ?? 'Untitled idea',
    subtitle: makeSubtitle(track.takeName, track.fragment),
    audioPath: track.audioPath,
    durationMs: track.durationMs,
    tempoBpm: track.fragment.tempoBpm,
    musicalKey: track.fragment.musicalKey,
    lyrics: track.fragment.body,
  };
}

/** A playlist's audio entries as tracks. Videos are left out: they're watched, not queued. */
export function playlistEntriesToTracks(entries: readonly PlaylistEntry[], fragmentsById: ReadonlyMap<string, Fragment>): MusicTrack[] {
  const tracks: MusicTrack[] = [];
  for (const entry of entries) {
    const fragment = fragmentsById.get(entry.fragmentId);
    if (entry.isVideo || !fragment) continue;
    tracks.push({
      trackId: entry.itemId,
      fragmentId: entry.fragmentId,
      title: entry.title,
      subtitle: makeSubtitle(entry.detail, fragment),
      audioPath: entry.mediaPath,
      durationMs: entry.durationMs,
      tempoBpm: fragment.tempoBpm,
      musicalKey: fragment.musicalKey,
      lyrics: fragment.body,
    });
  }
  return tracks;
}

/** The Library's songs: titled ideas with a recording, not released, A to Z. */
export function buildSongList(fragments: readonly Fragment[]): MusicTrack[] {
  return fragments
    .filter((fragment) => fragment.state !== 'released' && fragment.title !== null && fragment.title.trim() !== '' && fragment.audioPath !== null)
    .sort((first, second) => (first.title ?? '').localeCompare(second.title ?? '', undefined, { sensitivity: 'base' }))
    .map((fragment) => fragmentToTrack(fragment))
    .filter((track): track is MusicTrack => track !== null);
}

/**
 * Shuffles a queue but keeps the chosen track first, so turning shuffle on
 * never interrupts what's playing.
 */
export function shuffleKeepingFirst(tracks: readonly MusicTrack[], firstIndex: number, random: () => number): MusicTrack[] {
  if (tracks.length === 0) return [];
  const safeFirstIndex = Math.min(Math.max(firstIndex, 0), tracks.length - 1);
  const rest = tracks.filter((_, index) => index !== safeFirstIndex);
  for (let index = rest.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [rest[index], rest[swapIndex]] = [rest[swapIndex], rest[index]];
  }
  return [tracks[safeFirstIndex], ...rest];
}

/** Total length of tracks with a known duration. */
export function getTotalDurationMs(tracks: readonly MusicTrack[]): number {
  return tracks.reduce((sum, track) => sum + (track.durationMs ?? 0), 0);
}
