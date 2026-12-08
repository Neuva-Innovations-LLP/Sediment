/**
 * services/playlist-service.ts
 *
 * Playlists: the user's own running orders, mixing ideas' recordings, takes
 * and videos (a set list, a demo order, "songs for the EP").
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import { createId } from '@/core/ids';
import type { Playlist } from '@/core/types';
import { getAllTakesAsync } from '@/data/take-repository';
import { getAllFragmentsAsync } from '@/data/fragment-repository';
import {
  getNextPlaylistPositionAsync,
  getPlaylistAsync,
  getPlaylistItemsAsync,
  insertPlaylistAsync,
  insertPlaylistItemAsync,
} from '@/data/playlist-repository';
import { playlistEntriesToTracks, type MusicTrack } from '@/engines/music-queue';
import { buildAddableRecordings, resolvePlaylistEntries, type AddableRecording, type PlaylistEntry } from '@/engines/playlist-order';

/** Longest playlist name kept. */
export const PLAYLIST_NAME_MAX_LENGTH = 60;

/** Trims and shortens a typed name; falls back to "Playlist". */
export function cleanPlaylistName(typedName: string): string {
  return typedName.trim().slice(0, PLAYLIST_NAME_MAX_LENGTH) || 'Playlist';
}

/** Creates an empty playlist and returns it. */
export async function createPlaylistAsync(database: SQLiteDatabase, typedName: string): Promise<Playlist> {
  const nowMs = Date.now();
  const playlist: Playlist = { id: createId(nowMs), name: cleanPlaylistName(typedName), createdAt: nowMs };
  await insertPlaylistAsync(database, playlist);
  return playlist;
}

/** Adds an idea's main recording (takeId null) or one of its takes/videos to the end of a playlist. */
export async function addToPlaylistAsync(
  database: SQLiteDatabase,
  playlistId: string,
  fragmentId: string,
  takeId: string | null
): Promise<void> {
  const nowMs = Date.now();
  await insertPlaylistItemAsync(database, {
    id: createId(nowMs),
    playlistId,
    fragmentId,
    takeId,
    position: await getNextPlaylistPositionAsync(database, playlistId),
    addedAt: nowMs,
  });
}

/** Every recording, take and video in the app that could go into a playlist ("Add songs"). */
export async function loadAddableRecordingsAsync(database: SQLiteDatabase): Promise<AddableRecording[]> {
  const [fragments, takes] = await Promise.all([getAllFragmentsAsync(database), getAllTakesAsync(database)]);
  return buildAddableRecordings(fragments, takes);
}

/** Adds several recordings to the end of a playlist, in the order given. */
export async function addManyToPlaylistAsync(
  database: SQLiteDatabase,
  playlistId: string,
  recordings: readonly Pick<AddableRecording, 'fragmentId' | 'takeId'>[]
): Promise<void> {
  await database.withTransactionAsync(async () => {
    for (const recording of recordings) await addToPlaylistAsync(database, playlistId, recording.fragmentId, recording.takeId);
  });
}

/** A loaded playlist: every entry (audio and video) and the audio entries as music-player tracks. */
export interface LoadedPlaylist {
  playlist: Playlist;
  entries: PlaylistEntry[];
  tracks: MusicTrack[];
}

/** A playlist with its playable entries, or null if it was deleted. */
export async function loadPlaylistAsync(database: SQLiteDatabase, playlistId: string): Promise<LoadedPlaylist | null> {
  const playlist = await getPlaylistAsync(database, playlistId);
  if (!playlist) return null;
  const [items, fragments, takes] = await Promise.all([
    getPlaylistItemsAsync(database, playlistId),
    getAllFragmentsAsync(database),
    getAllTakesAsync(database),
  ]);
  const fragmentsById = new Map(fragments.map((fragment) => [fragment.id, fragment]));
  const entries = resolvePlaylistEntries(items, fragmentsById, new Map(takes.map((take) => [take.id, take])));
  return { playlist, entries, tracks: playlistEntriesToTracks(entries, fragmentsById) };
}
