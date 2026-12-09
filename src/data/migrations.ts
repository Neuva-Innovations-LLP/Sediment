/**
 * data/migrations.ts
 *
 * Database schema history. Each migration runs once, in order, and the current
 * version is stored in SQLite's built-in `PRAGMA user_version`.
 *
 * Rules:
 * - Never edit a migration that has shipped. Add a new one instead.
 * - Column names are snake_case (docs/CONVENTIONS.md §1).
 * - Timestamps are INTEGER epoch milliseconds.
 */

import type { SQLiteDatabase } from 'expo-sqlite';

/** One schema step. `version` must be 1, 2, 3… with no gaps. */
interface Migration {
  version: number;
  description: string;
  sql: string;
}

/** All migrations, oldest first. */
export const MIGRATIONS: readonly Migration[] = [
  {
    version: 1,
    description: 'fragments, impressions and settings tables',
    sql: `
      -- Every captured idea (hum, lyric line, or both).
      CREATE TABLE IF NOT EXISTS fragments (
        id               TEXT PRIMARY KEY NOT NULL,
        kind             TEXT NOT NULL CHECK (kind IN ('audio', 'text', 'mixed')),
        title            TEXT,
        body             TEXT,
        audio_path       TEXT,
        duration_ms      INTEGER,
        state            TEXT NOT NULL DEFAULT 'sinking' CHECK (state IN ('sinking', 'workbench', 'released')),
        created_at       INTEGER NOT NULL,
        last_touched_at  INTEGER NOT NULL,
        last_surfaced_at INTEGER,
        next_surface_at  INTEGER NOT NULL,
        surface_count    INTEGER NOT NULL DEFAULT 0,
        sink_level       INTEGER NOT NULL DEFAULT 0,
        released_at      INTEGER,
        is_imported      INTEGER NOT NULL DEFAULT 0
      );
      -- Resurfacing queries filter on state + next_surface_at.
      CREATE INDEX IF NOT EXISTS idx_fragments_state_next ON fragments (state, next_surface_at);

      -- One row each time a fragment is shown on a resurface card.
      -- Kept from day one so the on-device Taste Engine has history to learn from.
      CREATE TABLE IF NOT EXISTS impressions (
        id          TEXT PRIMARY KEY NOT NULL,
        fragment_id TEXT NOT NULL REFERENCES fragments (id) ON DELETE CASCADE,
        mode        TEXT NOT NULL CHECK (mode IN ('tide', 'dive')),
        shown_at    INTEGER NOT NULL,
        score       REAL NOT NULL,
        propensity  REAL NOT NULL,
        decision    TEXT CHECK (decision IN ('rescue', 'let_sink', 'combine', 'release')),
        decided_at  INTEGER
      );
      CREATE INDEX IF NOT EXISTS idx_impressions_fragment ON impressions (fragment_id);

      -- Simple key/value settings (Tide time, backup folder, onboarding flags).
      CREATE TABLE IF NOT EXISTS settings (
        key   TEXT PRIMARY KEY NOT NULL,
        value TEXT NOT NULL
      );
    `,
  },
  {
    version: 2,
    description: 'musical key and tempo on fragments',
    sql: `
      -- Optional musical details a songwriter can attach to an idea.
      ALTER TABLE fragments ADD COLUMN musical_key TEXT;
      ALTER TABLE fragments ADD COLUMN tempo_bpm INTEGER;
    `,
  },
  {
    version: 3,
    description: 'takes: extra recordings attached to an idea',
    sql: `
      -- The first recording stays in fragments.audio_path; later ones are takes.
      CREATE TABLE IF NOT EXISTS takes (
        id          TEXT PRIMARY KEY NOT NULL,
        fragment_id TEXT NOT NULL REFERENCES fragments (id) ON DELETE CASCADE,
        audio_path  TEXT NOT NULL,
        duration_ms INTEGER,
        created_at  INTEGER NOT NULL,
        label       TEXT
      );
      CREATE INDEX IF NOT EXISTS idx_takes_fragment ON takes (fragment_id, created_at);
    `,
  },
  {
    version: 4,
    description: 'take kinds (take, stem, video) and playlists',
    sql: `
      -- Stems are parts of a multitrack song; videos are video files. Existing rows are takes.
      ALTER TABLE takes ADD COLUMN kind TEXT NOT NULL DEFAULT 'take' CHECK (kind IN ('take', 'stem', 'video'));

      CREATE TABLE IF NOT EXISTS playlists (
        id         TEXT PRIMARY KEY NOT NULL,
        name       TEXT NOT NULL,
        created_at INTEGER NOT NULL
      );

      -- take_id NULL = the idea's main recording. Deleting the idea or take removes the entry.
      CREATE TABLE IF NOT EXISTS playlist_items (
        id          TEXT PRIMARY KEY NOT NULL,
        playlist_id TEXT NOT NULL REFERENCES playlists (id) ON DELETE CASCADE,
        fragment_id TEXT NOT NULL REFERENCES fragments (id) ON DELETE CASCADE,
        take_id     TEXT REFERENCES takes (id) ON DELETE CASCADE,
        position    INTEGER NOT NULL,
        added_at    INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_playlist_items_playlist ON playlist_items (playlist_id, position);
    `,
  },
  {
    version: 5,
    description: 'song details (artist, album, year, genre, composer) on fragments',
    sql: `
      -- Typed by the user on the idea page; shown in place of the file's own tags.
      ALTER TABLE fragments ADD COLUMN artist TEXT;
      ALTER TABLE fragments ADD COLUMN album TEXT;
      ALTER TABLE fragments ADD COLUMN release_year TEXT;
      ALTER TABLE fragments ADD COLUMN genre TEXT;
      ALTER TABLE fragments ADD COLUMN composer TEXT;
    `,
  },
  {
    version: 6,
    description: 'album artist and comment on fragments',
    sql: `
      -- Edited with the other song details and written into the audio file's tags.
      ALTER TABLE fragments ADD COLUMN album_artist TEXT;
      ALTER TABLE fragments ADD COLUMN comment TEXT;
    `,
  },
  {
    version: 7,
    description: 'synced (timed) lyrics on fragments',
    sql: `
      -- LRC text ("[01:23.45]Line"), from the Sync lyrics screen or a timed lyrics file (engines/lyric-sync.ts).
      ALTER TABLE fragments ADD COLUMN synced_lyrics TEXT;
    `,
  },
];

/** Latest schema version the app knows about. */
export const LATEST_SCHEMA_VERSION = MIGRATIONS[MIGRATIONS.length - 1].version;

/**
 * Brings the database up to the latest schema. Safe to call on every launch.
 * Used as the `onInit` callback of <SQLiteProvider>.
 */
export async function migrateDatabaseAsync(database: SQLiteDatabase): Promise<void> {
  // WAL = faster writes and safe concurrent reads; foreign keys are off by default in SQLite.
  await database.execAsync('PRAGMA journal_mode = WAL; PRAGMA foreign_keys = ON;');

  const versionRow = await database.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const currentVersion = versionRow?.user_version ?? 0;

  for (const migration of MIGRATIONS) {
    if (migration.version <= currentVersion) continue;
    // Each migration and its version bump happen atomically.
    await database.withTransactionAsync(async () => {
      await database.execAsync(migration.sql);
      // PRAGMA can't take bound parameters; the version is a trusted integer constant.
      await database.execAsync(`PRAGMA user_version = ${migration.version}`);
    });
  }
}
