/**
 * data/take-repository.ts
 *
 * All SQL for the `takes` table: extra recordings attached to an idea.
 * Deleting an idea's row deletes its takes too (ON DELETE CASCADE).
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import type { Take } from '@/core/types';

import { rowToTake, takeToRow, type TakeRow } from './row-mappers';

/** Inserts a take. With `ignoreExisting`, a take whose id is already present is skipped (backup restore). */
export async function insertTakeAsync(database: SQLiteDatabase, take: Take, ignoreExisting: boolean = false): Promise<void> {
  const row = takeToRow(take);
  await database.runAsync(
    `INSERT ${ignoreExisting ? 'OR IGNORE' : ''} INTO takes (id, fragment_id, audio_path, duration_ms, created_at, label, kind)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
    [row.id, row.fragment_id, row.audio_path, row.duration_ms, row.created_at, row.label, row.kind ?? 'take']
  );
}

/** An idea's takes, oldest first. */
export async function getTakesForFragmentAsync(database: SQLiteDatabase, fragmentId: string): Promise<Take[]> {
  const rows = await database.getAllAsync<TakeRow>('SELECT * FROM takes WHERE fragment_id = ? ORDER BY created_at ASC', [fragmentId]);
  return rows.map(rowToTake);
}

/** Every take (backup export, Listen queue). */
export async function getAllTakesAsync(database: SQLiteDatabase): Promise<Take[]> {
  const rows = await database.getAllAsync<TakeRow>('SELECT * FROM takes ORDER BY created_at ASC');
  return rows.map(rowToTake);
}

/** Loads one take, or null. */
export async function getTakeAsync(database: SQLiteDatabase, takeId: string): Promise<Take | null> {
  const row = await database.getFirstAsync<TakeRow>('SELECT * FROM takes WHERE id = ?', [takeId]);
  return row ? rowToTake(row) : null;
}

/** Sets or clears a take's label. */
export async function updateTakeLabelAsync(database: SQLiteDatabase, takeId: string, label: string | null): Promise<void> {
  await database.runAsync('UPDATE takes SET label = ? WHERE id = ?', [label, takeId]);
}

/** Deletes a take's row. Its file is removed by the caller. */
export async function deleteTakeAsync(database: SQLiteDatabase, takeId: string): Promise<void> {
  await database.runAsync('DELETE FROM takes WHERE id = ?', [takeId]);
}
