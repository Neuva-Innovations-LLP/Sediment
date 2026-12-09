/**
 * services/music-library.ts
 *
 * Loads what the Library tab shows and what its stations play: the song
 * list, the user's playlists, and the three Listen stations (Workbench, last
 * three days, a shuffle of the Sink).
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import { getAllFragmentsAsync } from '@/data/fragment-repository';
import { getPlaylistSummariesAsync, type PlaylistSummary } from '@/data/playlist-repository';
import { getAllTakesAsync } from '@/data/take-repository';
import { buildListenQueue, type ListenSource } from '@/engines/listen-queue';
import { buildSongList, listenTrackToMusicTrack, type MusicTrack } from '@/engines/music-queue';

import { doesAudioFileExist } from './audio-storage';

/** A station shown at the top of the Library. */
export interface Station {
  source: ListenSource;
  name: string;
  description: string;
}

/** The three stations, in display order. */
export const STATIONS: Station[] = [
  { source: 'workbench', name: 'Workbench', description: 'Every take of what you’re working on' },
  { source: 'recent', name: 'Last 3 days', description: 'What you recorded lately' },
  { source: 'shuffle', name: 'Sink radio', description: 'Old ideas, one at a time' },
];

/** Everything the Library tab lists. */
export interface LibraryData {
  songs: MusicTrack[];
  playlists: PlaylistSummary[];
}

/** Loads the song list and playlists. */
export async function loadLibraryAsync(database: SQLiteDatabase): Promise<LibraryData> {
  const [fragments, playlists] = await Promise.all([getAllFragmentsAsync(database), getPlaylistSummariesAsync(database)]);
  return { songs: buildSongList(fragments).filter((track) => doesAudioFileExist(track.audioPath)), playlists };
}

/** Builds a station's queue now, keeping only tracks whose file exists. */
export async function loadStationTracksAsync(database: SQLiteDatabase, source: ListenSource): Promise<MusicTrack[]> {
  const [fragments, takes] = await Promise.all([getAllFragmentsAsync(database), getAllTakesAsync(database)]);
  return buildListenQueue(source, fragments, takes, Date.now(), Math.random)
    .filter((track) => doesAudioFileExist(track.audioPath))
    .map(listenTrackToMusicTrack);
}
