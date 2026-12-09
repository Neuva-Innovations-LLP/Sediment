/**
 * data/playlist-repository.ts
 *
 * All SQL for the `playlists` and `playlist_items` tables.
 * Deleting a playlist deletes its items; deleting an idea or take removes it
 * from every playlist (ON DELETE CASCADE).
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import type { Playlist, PlaylistItem } from '@/core/types';

import { playlistItemToRow, playlistToRow, rowToPlaylist, rowToPlaylistItem, type PlaylistItemRow, type PlaylistRow } from './row-mappers';

/** A playlist with how many items it holds (for the list screen). */
export interface PlaylistSummary extends Playlist {
  itemCount: number;
}

/** Inserts a playlist. With `ignoreExisting`, an existing id is skipped (backup restore). */
export async function insertPlaylistAsync(database: SQLiteDatabase, playlist: Playlist, ignoreExisting: boolean = false): Promise<void> {
  const row = playlistToRow(playlist);
  await database.runAsync(`INSERT ${ignoreExisting ? 'OR IGNORE' : ''} INTO playlists (id, name, created_at) VALUES (?, ?, ?)`, [
    row.id,
    row.name,
    row.created_at,
  ]);
}

/**
 * Every playlist, newest first, with item counts. Counts only items that can
 * still play, by the same rule as engines/playlist-order.ts: an item whose idea
 * was released (kept 30 days for restoring), whose take was deleted, or whose
 * idea has no main recording is not counted, so the Library's number matches
 * what the playlist page shows.
 */
export async function getPlaylistSummariesAsync(database: SQLiteDatabase): Promise<PlaylistSummary[]> {
  const rows = await database.getAllAsync<PlaylistRow & { item_count: number }>(
    `SELECT playlists.*,
       COUNT(CASE WHEN fragments.state != 'released'
                   AND ((playlist_items.take_id IS NULL AND fragments.audio_path IS NOT NULL) OR takes.id IS NOT NULL)
                  THEN 1 END) AS item_count
     FROM playlists
     LEFT JOIN playlist_items ON playlist_items.playlist_id = playlists.id
     LEFT JOIN fragments ON fragments.id = playlist_items.fragment_id
     LEFT JOIN takes ON takes.id = playlist_items.take_id
     GROUP BY playlists.id ORDER BY playlists.created_at DESC`
  );
  return rows.map((row) => ({ ...rowToPlaylist(row), itemCount: row.item_count }));
}

/** Every playlist (backup export). */
export async function getAllPlaylistsAsync(database: SQLiteDatabase): Promise<Playlist[]> {
  const rows = await database.getAllAsync<PlaylistRow>('SELECT * FROM playlists ORDER BY created_at ASC');
  return rows.map(rowToPlaylist);
}

/** One playlist, or null. */
export async function getPlaylistAsync(database: SQLiteDatabase, playlistId: string): Promise<Playlist | null> {
  const row = await database.getFirstAsync<PlaylistRow>('SELECT * FROM playlists WHERE id = ?', [playlistId]);
  return row ? rowToPlaylist(row) : null;
}

/** Renames a playlist. */
export async function renamePlaylistAsync(database: SQLiteDatabase, playlistId: string, name: string): Promise<void> {
  await database.runAsync('UPDATE playlists SET name = ? WHERE id = ?', [name, playlistId]);
}

/** Deletes a playlist and its items (not the recordings themselves). */
export async function deletePlaylistAsync(database: SQLiteDatabase, playlistId: string): Promise<void> {
  await database.runAsync('DELETE FROM playlists WHERE id = ?', [playlistId]);
}

/** Inserts an item. With `ignoreExisting`, an existing id is skipped (backup restore). */
export async function insertPlaylistItemAsync(database: SQLiteDatabase, item: PlaylistItem, ignoreExisting: boolean = false): Promise<void> {
  const row = playlistItemToRow(item);
  await database.runAsync(
    `INSERT ${ignoreExisting ? 'OR IGNORE' : ''} INTO playlist_items (id, playlist_id, fragment_id, take_id, position, added_at)
     VALUES (?, ?, ?, ?, ?, ?)`,
    [row.id, row.playlist_id, row.fragment_id, row.take_id, row.position, row.added_at]
  );
}

/** A playlist's items in play order. */
export async function getPlaylistItemsAsync(database: SQLiteDatabase, playlistId: string): Promise<PlaylistItem[]> {
  const rows = await database.getAllAsync<PlaylistItemRow>('SELECT * FROM playlist_items WHERE playlist_id = ? ORDER BY position ASC', [
    playlistId,
  ]);
  return rows.map(rowToPlaylistItem);
}

/** Every item of every playlist (backup export). */
export async function getAllPlaylistItemsAsync(database: SQLiteDatabase): Promise<PlaylistItem[]> {
  const rows = await database.getAllAsync<PlaylistItemRow>('SELECT * FROM playlist_items ORDER BY playlist_id, position');
  return rows.map(rowToPlaylistItem);
}

/** The position after the playlist's last item. */
export async function getNextPlaylistPositionAsync(database: SQLiteDatabase, playlistId: string): Promise<number> {
  const row = await database.getFirstAsync<{ max_position: number | null }>(
    'SELECT MAX(position) AS max_position FROM playlist_items WHERE playlist_id = ?',
    [playlistId]
  );
  return (row?.max_position ?? -1) + 1;
}

/** Removes one item from a playlist. */
export async function deletePlaylistItemAsync(database: SQLiteDatabase, itemId: string): Promise<void> {
  await database.runAsync('DELETE FROM playlist_items WHERE id = ?', [itemId]);
}

/** Rewrites positions so items play in the given order. */
export async function setPlaylistOrderAsync(database: SQLiteDatabase, orderedItemIds: readonly string[]): Promise<void> {
  await database.withTransactionAsync(async () => {
    for (const [position, itemId] of orderedItemIds.entries()) {
      await database.runAsync('UPDATE playlist_items SET position = ? WHERE id = ?', [position, itemId]);
    }
  });
}
