/**
 * data/impression-repository.ts
 *
 * SQL for the `impressions` table: a log of every resurfaced card and the
 * user's decision. This is the raw material for the future Taste Engine.
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import type { Impression, ResurfaceDecision } from '@/core/types';

import { impressionToRow, rowToImpression, type ImpressionRow } from './row-mappers';

/** Saves a new impression. With `ignoreExisting`, an existing id is left untouched (restore-merge). */
export async function insertImpressionAsync(
  database: SQLiteDatabase,
  impression: Impression,
  ignoreExisting: boolean = false
): Promise<void> {
  const row = impressionToRow(impression);
  await database.runAsync(
    `INSERT ${ignoreExisting ? 'OR IGNORE' : ''} INTO impressions
      (id, fragment_id, mode, shown_at, score, propensity, decision, decided_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
    [row.id, row.fragment_id, row.mode, row.shown_at, row.score, row.propensity, row.decision, row.decided_at]
  );
}

/** Records the user's decision on a previously shown card. */
export async function recordDecisionAsync(
  database: SQLiteDatabase,
  impressionId: string,
  decision: ResurfaceDecision,
  decidedAt: number
): Promise<void> {
  await database.runAsync('UPDATE impressions SET decision = ?, decided_at = ? WHERE id = ?', [
    decision,
    decidedAt,
    impressionId,
  ]);
}

/** Total number of impressions ever logged (0 means the onboarding exception still applies). */
export async function countImpressionsAsync(database: SQLiteDatabase): Promise<number> {
  const row = await database.getFirstAsync<{ impression_count: number }>(
    'SELECT COUNT(*) AS impression_count FROM impressions'
  );
  return row?.impression_count ?? 0;
}

/** All impressions, oldest first (used by backup export). */
export async function getAllImpressionsAsync(database: SQLiteDatabase): Promise<Impression[]> {
  const rows = await database.getAllAsync<ImpressionRow>('SELECT * FROM impressions ORDER BY shown_at ASC');
  return rows.map(rowToImpression);
}
