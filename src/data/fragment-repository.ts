/**
 * data/fragment-repository.ts
 *
 * All SQL for the `fragments` table. Screens and services call these functions;
 * nothing else in the app writes fragment SQL.
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import { createAutoTitle } from '@/core/labels';
import { createId } from '@/core/ids';
import type { Fragment, FragmentState, NewFragmentInput } from '@/core/types';
import { getInitialNextSurfaceAt } from '@/engines/resurface-engine';

import { buildFragmentUpdate, fragmentToRow, rowToFragment, type FragmentRow } from './row-mappers';

/** Builds a complete Fragment from capture input (no I/O). */
export function buildNewFragment(input: NewFragmentInput, nowMs: number, fragmentId: string = createId(nowMs)): Fragment {
  return {
    id: fragmentId,
    kind: input.kind,
    title: input.title ?? createAutoTitle(input.kind, nowMs),
    body: input.body ?? null,
    audioPath: input.audioPath ?? null,
    durationMs: input.durationMs ?? null,
    state: 'sinking',
    createdAt: nowMs,
    lastTouchedAt: nowMs,
    lastSurfacedAt: null,
    nextSurfaceAt: getInitialNextSurfaceAt(nowMs),
    surfaceCount: 0,
    sinkLevel: 0,
    releasedAt: null,
    isImported: input.isImported ?? false,
    musicalKey: null,
    tempoBpm: null,
    artist: null,
    album: null,
    releaseYear: null,
    genre: null,
    composer: null,
    albumArtist: null,
    comment: null,
    syncedLyrics: null,
  };
}

/** Inserts a fragment. With `ignoreExisting`, a row with the same id is left untouched (used by restore-merge). */
export async function insertFragmentAsync(
  database: SQLiteDatabase,
  fragment: Fragment,
  ignoreExisting: boolean = false
): Promise<void> {
  const row = fragmentToRow(fragment);
  await database.runAsync(
    `INSERT ${ignoreExisting ? 'OR IGNORE' : ''} INTO fragments (
      id, kind, title, body, audio_path, duration_ms, state, created_at, last_touched_at,
      last_surfaced_at, next_surface_at, surface_count, sink_level, released_at, is_imported,
      musical_key, tempo_bpm, artist, album, release_year, genre, composer, album_artist, comment,
      synced_lyrics
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      row.id,
      row.kind,
      row.title,
      row.body,
      row.audio_path,
      row.duration_ms,
      row.state,
      row.created_at,
      row.last_touched_at,
      row.last_surfaced_at,
      row.next_surface_at,
      row.surface_count,
      row.sink_level,
      row.released_at,
      row.is_imported,
      row.musical_key ?? null,
      row.tempo_bpm ?? null,
      row.artist ?? null,
      row.album ?? null,
      row.release_year ?? null,
      row.genre ?? null,
      row.composer ?? null,
      row.album_artist ?? null,
      row.comment ?? null,
      row.synced_lyrics ?? null,
    ]
  );
}

/** Applies a partial update to one fragment. No-op for an empty patch. */
export async function updateFragmentAsync(
  database: SQLiteDatabase,
  fragmentId: string,
  patch: Partial<Fragment>
): Promise<void> {
  const { setClause, values } = buildFragmentUpdate(patch);
  if (setClause === '') return;
  await database.runAsync(`UPDATE fragments SET ${setClause} WHERE id = ?`, [...values, fragmentId]);
}

/** Permanently deletes a fragment row (impressions cascade). Audio files are removed by the caller. */
export async function deleteFragmentAsync(database: SQLiteDatabase, fragmentId: string): Promise<void> {
  await database.runAsync('DELETE FROM fragments WHERE id = ?', [fragmentId]);
}

/** Loads one fragment, or null if it doesn't exist. */
export async function getFragmentAsync(database: SQLiteDatabase, fragmentId: string): Promise<Fragment | null> {
  const row = await database.getFirstAsync<FragmentRow>('SELECT * FROM fragments WHERE id = ?', [fragmentId]);
  return row ? rowToFragment(row) : null;
}

/** Loads every fragment, newest first. Fine for MVP archive sizes (thousands of rows). */
export async function getAllFragmentsAsync(database: SQLiteDatabase): Promise<Fragment[]> {
  const rows = await database.getAllAsync<FragmentRow>('SELECT * FROM fragments ORDER BY created_at DESC');
  return rows.map(rowToFragment);
}

/** Loads fragments in one state, newest first. */
export async function getFragmentsByStateAsync(database: SQLiteDatabase, state: FragmentState): Promise<Fragment[]> {
  const rows = await database.getAllAsync<FragmentRow>(
    'SELECT * FROM fragments WHERE state = ? ORDER BY created_at DESC',
    [state]
  );
  return rows.map(rowToFragment);
}

/** Counts fragments in one state (e.g. to check Workbench capacity). */
export async function countFragmentsByStateAsync(database: SQLiteDatabase, state: FragmentState): Promise<number> {
  const row = await database.getFirstAsync<{ fragment_count: number }>(
    'SELECT COUNT(*) AS fragment_count FROM fragments WHERE state = ?',
    [state]
  );
  return row?.fragment_count ?? 0;
}
