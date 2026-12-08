/**
 * services/backup-format.ts
 *
 * The backup ZIP format, as pure functions (no files, no database) so it can be
 * unit-tested. The format is deliberately open: people can unzip it and use
 * their ideas without the app.
 *
 *   sediment-backup-2026-12-04-0930.zip
 *   ├── manifest.json                 format id + version, counts, export time
 *   ├── db.json                       { fragments, impressions, takes, playlists, playlistItems } as rows
 *   └── fragments/<fragmentId>/
 *       ├── original.<ext>            the main recording (if any): m4a for in-app recordings,
 *       │                             the original format for imports (mp3, ogg…)
 *       ├── take-<takeId>.<ext>       takes, stems and videos attached later (format v2+;
 *       │                             the row's `kind` says which, v3+)
 *       └── lyric.md                  title + text (if any), human-readable
 *
 * Version history: v1 = fragments + impressions. v2 = adds takes. v3 = takes
 * carry a kind (take, stem, video) and playlists are included. Older backups
 * restore fine; an older app refuses a newer backup with a clear message.
 *
 * Rows use the same snake_case shape as the database. `audio_path` stays
 * relative, so a backup restores correctly on a different phone.
 *
 * The library folder (services/library-folder-service.ts) uses this same
 * layout, unzipped, so a folder copy and a ZIP backup read back the same way:
 * getBackupTextEntries and getBackupAudioEntries describe the files, and
 * readBackupEntries turns files back into contents.
 */

import { strFromU8, strToU8, unzipSync, zipSync, type Zippable } from 'fflate';

import { getFileNameFromPath, getTakeIdFromFileName, isOriginalAudioFileName } from '@/core/audio-files';
import { BACKUP_FORMAT_VERSION, LYRIC_FILE_NAME } from '@/core/constants';
import type { FragmentRow, ImpressionRow, PlaylistItemRow, PlaylistRow, TakeRow } from '@/data/row-mappers';

/** Identifies a Sediment backup (so random ZIPs are rejected with a clear message). */
export const BACKUP_FORMAT_ID = 'sediment-backup';

/** Contents of manifest.json. */
export interface BackupManifest {
  format: typeof BACKUP_FORMAT_ID;
  formatVersion: number;
  appVersion: string;
  exportedAt: number;
  fragmentCount: number;
  impressionCount: number;
  /** Added in format v2. */
  takeCount?: number;
  /** Added in format v3. */
  playlistCount?: number;
}

/** Everything a backup contains, in memory. */
export interface BackupContents {
  manifest: BackupManifest;
  fragmentRows: FragmentRow[];
  impressionRows: ImpressionRow[];
  /** Audio bytes by fragment id. */
  audioBytesByFragmentId: Map<string, Uint8Array>;
  /** Audio file name ("original.<ext>") by fragment id; filled when unpacking. */
  audioFileNameByFragmentId?: Map<string, string>;
  /** Extra recordings (format v2+). */
  takeRows: TakeRow[];
  /** Take audio bytes by take id. */
  takeAudioBytesByTakeId: Map<string, Uint8Array>;
  /** Take file name ("take-<id>.<ext>") by take id; filled when unpacking. */
  takeAudioFileNameByTakeId?: Map<string, string>;
  /** Playlists and their items (format v3+). Empty when absent. */
  playlistRows?: PlaylistRow[];
  playlistItemRows?: PlaylistItemRow[];
}

/** Why a file could not be read as a backup. */
export class BackupFormatError extends Error {}

/** Builds the backup file name for a moment, e.g. "sediment-backup-2026-12-04-0930.zip". */
export function createBackupFileName(exportedAt: number): string {
  const date = new Date(exportedAt);
  const twoDigits = (value: number) => value.toString().padStart(2, '0');
  return (
    `${BACKUP_FORMAT_ID}-${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())}` +
    `-${twoDigits(date.getHours())}${twoDigits(date.getMinutes())}.zip`
  );
}

/** Human-readable markdown for a fragment's text, or null if it has none. */
export function createLyricMarkdown(fragmentRow: FragmentRow): string | null {
  if (!fragmentRow.body) return null;
  return `# ${fragmentRow.title ?? 'Untitled'}\n\n${fragmentRow.body}\n`;
}

/** The rows a backup holds (no audio). */
export type BackupRows = Pick<BackupContents, 'fragmentRows' | 'impressionRows' | 'takeRows' | 'playlistRows' | 'playlistItemRows'>;

/** Where one stored recording goes in the layout. */
export interface BackupAudioEntry {
  /** Path inside the backup, e.g. "fragments/<id>/original.mp3". */
  entryPath: string;
  /** The recording's relative path on the phone. */
  audioPath: string;
  fragmentId: string;
  /** Set for takes, stems and videos; null for an idea's main recording. */
  takeId: string | null;
}

/** manifest.json, db.json and each idea's lyric.md, as text by entry path. */
export function getBackupTextEntries(rows: BackupRows, meta: { appVersion: string; exportedAt: number }): Record<string, string> {
  const manifest: BackupManifest = {
    format: BACKUP_FORMAT_ID,
    formatVersion: BACKUP_FORMAT_VERSION,
    appVersion: meta.appVersion,
    exportedAt: meta.exportedAt,
    fragmentCount: rows.fragmentRows.length,
    impressionCount: rows.impressionRows.length,
    takeCount: rows.takeRows.length,
    playlistCount: rows.playlistRows?.length ?? 0,
  };
  const textEntries: Record<string, string> = {
    'manifest.json': JSON.stringify(manifest, null, 2),
    'db.json': JSON.stringify(
      {
        fragments: rows.fragmentRows,
        impressions: rows.impressionRows,
        takes: rows.takeRows,
        playlists: rows.playlistRows ?? [],
        playlistItems: rows.playlistItemRows ?? [],
      },
      null,
      2
    ),
  };
  for (const fragmentRow of rows.fragmentRows) {
    const lyricMarkdown = createLyricMarkdown(fragmentRow);
    if (lyricMarkdown) textEntries[`fragments/${fragmentRow.id}/${LYRIC_FILE_NAME}`] = lyricMarkdown;
  }
  return textEntries;
}

/**
 * Where every stored recording goes: each idea's main recording keeps its
 * real file name ("original.mp3", "original.m4a"…) so the format survives a
 * restore; takes go beside it as "take-<id>.<ext>".
 */
export function getBackupAudioEntries(rows: Pick<BackupRows, 'fragmentRows' | 'takeRows'>): BackupAudioEntry[] {
  const audioEntries: BackupAudioEntry[] = [];
  for (const fragmentRow of rows.fragmentRows) {
    if (!fragmentRow.audio_path) continue;
    audioEntries.push({
      entryPath: `fragments/${fragmentRow.id}/${getFileNameFromPath(fragmentRow.audio_path)}`,
      audioPath: fragmentRow.audio_path,
      fragmentId: fragmentRow.id,
      takeId: null,
    });
  }
  for (const takeRow of rows.takeRows) {
    audioEntries.push({
      entryPath: `fragments/${takeRow.fragment_id}/${getFileNameFromPath(takeRow.audio_path)}`,
      audioPath: takeRow.audio_path,
      fragmentId: takeRow.fragment_id,
      takeId: takeRow.id,
    });
  }
  return audioEntries;
}

/** Packs backup contents into ZIP bytes. */
export function packBackup(contents: Omit<BackupContents, 'manifest'> & { appVersion: string; exportedAt: number }): Uint8Array {
  const zipEntries: Zippable = {};
  for (const [entryPath, text] of Object.entries(getBackupTextEntries(contents, contents))) zipEntries[entryPath] = strToU8(text);
  for (const audioEntry of getBackupAudioEntries(contents)) {
    const audioBytes =
      audioEntry.takeId === null ? contents.audioBytesByFragmentId.get(audioEntry.fragmentId) : contents.takeAudioBytesByTakeId.get(audioEntry.takeId);
    // m4a is already compressed: store it as-is (level 0) to save time and battery.
    if (audioBytes) zipEntries[audioEntry.entryPath] = [audioBytes, { level: 0 }];
  }
  return zipSync(zipEntries, { level: 6 });
}

/**
 * Reads ZIP bytes back into backup contents, validating the format.
 * @throws BackupFormatError when the file isn't a usable Sediment backup.
 */
export function unpackBackup(zipBytes: Uint8Array): BackupContents {
  let zipEntries: Record<string, Uint8Array>;
  try {
    zipEntries = unzipSync(zipBytes);
  } catch {
    throw new BackupFormatError('This file is not a ZIP archive.');
  }
  return readBackupEntries(zipEntries);
}

/**
 * Reads backup files (by entry path, from a ZIP or a library folder) back
 * into backup contents, validating the format.
 * @throws BackupFormatError when they aren't a usable Sediment backup.
 */
export function readBackupEntries(zipEntries: Record<string, Uint8Array>): BackupContents {
  const manifestBytes = zipEntries['manifest.json'];
  const databaseBytes = zipEntries['db.json'];
  if (!manifestBytes || !databaseBytes) {
    throw new BackupFormatError('This is not a Sediment backup.');
  }

  const manifest = parseJson<BackupManifest>(manifestBytes);
  if (manifest.format !== BACKUP_FORMAT_ID) {
    throw new BackupFormatError('This is not a Sediment backup.');
  }
  if (manifest.formatVersion > BACKUP_FORMAT_VERSION) {
    throw new BackupFormatError('This backup was made by a newer version of Sediment. Please update the app first.');
  }

  const databaseJson = parseJson<{
    fragments?: FragmentRow[];
    impressions?: ImpressionRow[];
    takes?: TakeRow[];
    playlists?: PlaylistRow[];
    playlistItems?: PlaylistItemRow[];
  }>(databaseBytes);
  const fragmentRows = databaseJson.fragments ?? [];
  const impressionRows = databaseJson.impressions ?? [];
  const takeRows = databaseJson.takes ?? [];
  const playlistRows = databaseJson.playlists ?? [];
  const playlistItemRows = databaseJson.playlistItems ?? [];

  // Find each audio entry, whatever its extension:
  //   "fragments/<id>/original.<ext>"      → main recording
  //   "fragments/<id>/take-<takeId>.<ext>" → take (only if db.json lists that take for that idea)
  const audioBytesByFragmentId = new Map<string, Uint8Array>();
  const audioFileNameByFragmentId = new Map<string, string>();
  const takeAudioBytesByTakeId = new Map<string, Uint8Array>();
  const takeAudioFileNameByTakeId = new Map<string, string>();
  const fragmentIds = new Set(fragmentRows.map((fragmentRow) => fragmentRow.id));
  const fragmentIdByTakeId = new Map(takeRows.map((takeRow) => [takeRow.id, takeRow.fragment_id]));
  for (const [entryPath, entryBytes] of Object.entries(zipEntries)) {
    const pathParts = entryPath.split('/');
    if (pathParts.length !== 3 || pathParts[0] !== 'fragments') continue;
    const [, fragmentId, entryFileName] = pathParts;
    if (!fragmentIds.has(fragmentId)) continue;
    if (isOriginalAudioFileName(entryFileName)) {
      audioBytesByFragmentId.set(fragmentId, entryBytes);
      audioFileNameByFragmentId.set(fragmentId, entryFileName);
      continue;
    }
    const takeId = getTakeIdFromFileName(entryFileName);
    if (takeId && fragmentIdByTakeId.get(takeId) === fragmentId) {
      takeAudioBytesByTakeId.set(takeId, entryBytes);
      takeAudioFileNameByTakeId.set(takeId, entryFileName);
    }
  }

  return {
    manifest,
    fragmentRows,
    impressionRows,
    audioBytesByFragmentId,
    audioFileNameByFragmentId,
    takeRows,
    takeAudioBytesByTakeId,
    takeAudioFileNameByTakeId,
    playlistRows,
    playlistItemRows,
  };
}

/** Parses UTF-8 JSON bytes, turning syntax errors into BackupFormatError. */
function parseJson<Value>(jsonBytes: Uint8Array): Value {
  try {
    return JSON.parse(strFromU8(jsonBytes)) as Value;
  } catch {
    throw new BackupFormatError('The backup is damaged and could not be read.');
  }
}
