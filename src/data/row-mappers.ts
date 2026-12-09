/**
 * data/row-mappers.ts
 *
 * Converts between database rows (snake_case, SQLite types) and domain objects
 * (camelCase, booleans). Pure functions so they can be unit-tested without SQLite.
 */

import type {
  Fragment,
  FragmentKind,
  FragmentState,
  Impression,
  Playlist,
  PlaylistItem,
  ResurfaceDecision,
  ResurfaceMode,
  Take,
  TakeKind,
} from '@/core/types';
import { isDocumentIdName } from '@/core/audio-files';

/** Raw row of the `fragments` table, exactly as SQLite returns it. */
export interface FragmentRow {
  id: string;
  kind: string;
  title: string | null;
  body: string | null;
  audio_path: string | null;
  duration_ms: number | null;
  state: string;
  created_at: number;
  last_touched_at: number;
  last_surfaced_at: number | null;
  next_surface_at: number;
  surface_count: number;
  sink_level: number;
  released_at: number | null;
  /** SQLite has no boolean type: 0 or 1. */
  is_imported: number;
  /** Added in schema v2. Optional so backups made before v2 still read. */
  musical_key?: string | null;
  /** Added in schema v2. Optional so backups made before v2 still read. */
  tempo_bpm?: number | null;
  /** Added in schema v5 (song details). Optional so older backups still read. */
  artist?: string | null;
  album?: string | null;
  release_year?: string | null;
  genre?: string | null;
  composer?: string | null;
  /** Added in schema v6. Optional so older backups still read. */
  album_artist?: string | null;
  comment?: string | null;
  /** Added in schema v7. Optional so older backups still read. */
  synced_lyrics?: string | null;
}

/** Raw row of the `takes` table (schema v3). */
export interface TakeRow {
  id: string;
  fragment_id: string;
  audio_path: string;
  duration_ms: number | null;
  created_at: number;
  label: string | null;
  /** Added in schema v4. Optional so v2 backups (takes only) still read. */
  kind?: string;
}

/** Raw row of the `playlists` table (schema v4). */
export interface PlaylistRow {
  id: string;
  name: string;
  created_at: number;
}

/** Raw row of the `playlist_items` table (schema v4). */
export interface PlaylistItemRow {
  id: string;
  playlist_id: string;
  fragment_id: string;
  take_id: string | null;
  position: number;
  added_at: number;
}

/** Raw row of the `impressions` table. */
export interface ImpressionRow {
  id: string;
  fragment_id: string;
  mode: string;
  shown_at: number;
  score: number;
  propensity: number;
  decision: string | null;
  decided_at: number | null;
}

/** Row → Fragment. The CHECK constraints in the schema guarantee the string unions are valid. */
export function rowToFragment(row: FragmentRow): Fragment {
  return {
    id: row.id,
    kind: row.kind as FragmentKind,
    title: row.title,
    body: row.body,
    audioPath: row.audio_path,
    durationMs: row.duration_ms,
    state: row.state as FragmentState,
    createdAt: row.created_at,
    lastTouchedAt: row.last_touched_at,
    lastSurfacedAt: row.last_surfaced_at,
    nextSurfaceAt: row.next_surface_at,
    surfaceCount: row.surface_count,
    sinkLevel: row.sink_level,
    releasedAt: row.released_at,
    isImported: row.is_imported === 1,
    musicalKey: row.musical_key ?? null,
    tempoBpm: row.tempo_bpm ?? null,
    artist: row.artist ?? null,
    album: row.album ?? null,
    releaseYear: row.release_year ?? null,
    genre: row.genre ?? null,
    composer: row.composer ?? null,
    albumArtist: row.album_artist ?? null,
    comment: row.comment ?? null,
    syncedLyrics: row.synced_lyrics ?? null,
  };
}

/** Fragment → Row (used for inserts and for backup export). */
export function fragmentToRow(fragment: Fragment): FragmentRow {
  return {
    id: fragment.id,
    kind: fragment.kind,
    title: fragment.title,
    body: fragment.body,
    audio_path: fragment.audioPath,
    duration_ms: fragment.durationMs,
    state: fragment.state,
    created_at: fragment.createdAt,
    last_touched_at: fragment.lastTouchedAt,
    last_surfaced_at: fragment.lastSurfacedAt,
    next_surface_at: fragment.nextSurfaceAt,
    surface_count: fragment.surfaceCount,
    sink_level: fragment.sinkLevel,
    released_at: fragment.releasedAt,
    is_imported: fragment.isImported ? 1 : 0,
    musical_key: fragment.musicalKey,
    tempo_bpm: fragment.tempoBpm,
    artist: fragment.artist,
    album: fragment.album,
    release_year: fragment.releaseYear,
    genre: fragment.genre,
    composer: fragment.composer,
    album_artist: fragment.albumArtist,
    comment: fragment.comment,
    synced_lyrics: fragment.syncedLyrics,
  };
}

/** Row → Take. */
export function rowToTake(row: TakeRow): Take {
  return {
    id: row.id,
    fragmentId: row.fragment_id,
    audioPath: row.audio_path,
    durationMs: row.duration_ms,
    createdAt: row.created_at,
    // Videos picked before 0.1.1 could be labelled with a document id ("msf:1000454829"); show the default name instead.
    label: row.label !== null && isDocumentIdName(row.label) ? null : row.label,
    kind: (row.kind ?? 'take') as TakeKind,
  };
}

/** Take → Row. */
export function takeToRow(take: Take): TakeRow {
  return {
    id: take.id,
    fragment_id: take.fragmentId,
    audio_path: take.audioPath,
    duration_ms: take.durationMs,
    created_at: take.createdAt,
    label: take.label,
    kind: take.kind,
  };
}

/** Row → Playlist. */
export function rowToPlaylist(row: PlaylistRow): Playlist {
  return { id: row.id, name: row.name, createdAt: row.created_at };
}

/** Playlist → Row. */
export function playlistToRow(playlist: Playlist): PlaylistRow {
  return { id: playlist.id, name: playlist.name, created_at: playlist.createdAt };
}

/** Row → PlaylistItem. */
export function rowToPlaylistItem(row: PlaylistItemRow): PlaylistItem {
  return {
    id: row.id,
    playlistId: row.playlist_id,
    fragmentId: row.fragment_id,
    takeId: row.take_id,
    position: row.position,
    addedAt: row.added_at,
  };
}

/** PlaylistItem → Row. */
export function playlistItemToRow(item: PlaylistItem): PlaylistItemRow {
  return {
    id: item.id,
    playlist_id: item.playlistId,
    fragment_id: item.fragmentId,
    take_id: item.takeId,
    position: item.position,
    added_at: item.addedAt,
  };
}

/** Row → Impression. */
export function rowToImpression(row: ImpressionRow): Impression {
  return {
    id: row.id,
    fragmentId: row.fragment_id,
    mode: row.mode as ResurfaceMode,
    shownAt: row.shown_at,
    score: row.score,
    propensity: row.propensity,
    decision: row.decision as ResurfaceDecision | null,
    decidedAt: row.decided_at,
  };
}

/** Impression → Row. */
export function impressionToRow(impression: Impression): ImpressionRow {
  return {
    id: impression.id,
    fragment_id: impression.fragmentId,
    mode: impression.mode,
    shown_at: impression.shownAt,
    score: impression.score,
    propensity: impression.propensity,
    decision: impression.decision,
    decided_at: impression.decidedAt,
  };
}

/** Maps camelCase Fragment field names to their snake_case column names (for UPDATE patches). */
export const FRAGMENT_COLUMN_NAMES: Record<keyof Fragment, keyof FragmentRow> = {
  id: 'id',
  kind: 'kind',
  title: 'title',
  body: 'body',
  audioPath: 'audio_path',
  durationMs: 'duration_ms',
  state: 'state',
  createdAt: 'created_at',
  lastTouchedAt: 'last_touched_at',
  lastSurfacedAt: 'last_surfaced_at',
  nextSurfaceAt: 'next_surface_at',
  surfaceCount: 'surface_count',
  sinkLevel: 'sink_level',
  releasedAt: 'released_at',
  isImported: 'is_imported',
  musicalKey: 'musical_key',
  tempoBpm: 'tempo_bpm',
  artist: 'artist',
  album: 'album',
  releaseYear: 'release_year',
  genre: 'genre',
  composer: 'composer',
  albumArtist: 'album_artist',
  comment: 'comment',
  syncedLyrics: 'synced_lyrics',
};

/**
 * Turns a partial Fragment into an SQL SET clause + values, e.g.
 * { state: 'workbench', sinkLevel: 2 } → { setClause: 'state = ?, sink_level = ?', values: ['workbench', 2] }.
 * Column names come only from FRAGMENT_COLUMN_NAMES, never from user input.
 */
export function buildFragmentUpdate(patch: Partial<Fragment>): { setClause: string; values: (string | number | null)[] } {
  const assignments: string[] = [];
  const values: (string | number | null)[] = [];
  for (const [fieldName, fieldValue] of Object.entries(patch) as [keyof Fragment, Fragment[keyof Fragment]][]) {
    if (fieldName === 'id' || fieldValue === undefined) continue;
    assignments.push(`${FRAGMENT_COLUMN_NAMES[fieldName]} = ?`);
    values.push(typeof fieldValue === 'boolean' ? (fieldValue ? 1 : 0) : (fieldValue as string | number | null));
  }
  return { setClause: assignments.join(', '), values };
}
