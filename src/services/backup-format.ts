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
 *       ├── <Song title>.<ext>        the main recording (if any): m4a for in-app recordings,
 *       │                             the original format for imports (mp3, ogg…).
 *       │                             "original.<ext>" when the idea has no title (and in v1–v3).
 *       ├── <Song title> - <take>.<ext>  takes, stems and videos attached later (format v2+;
 *       │                             the row's `kind` says which, v3+). "take-<takeId>.<ext>" in v2–v3.
 *       └── lyric.md                  title + text (if any), human-readable
 *
 * Version history: v1 = fragments + impressions. v2 = adds takes. v3 = takes
 * carry a kind (take, stem, video) and playlists are included. v4 = recordings
are named after the song instead of "original" and "take-<id>", so the folder
reads well in a file manager; restore finds them through db.json. Older backups
 * restore fine; an older app refuses a newer backup with a clear message.
 *
 * Rows use the same snake_case shape as the database. `audio_path` stays
 * relative, so a backup restores correctly on a different phone.
 *
 * Before 0.1.2 a "library folder" kept this same layout unzipped in the
 * user's folder; readBackupEntries still reads such a folder back (restore),
 * the same way as a ZIP. Since 0.1.2 the folder holds only the ZIP, built by
 * packBackupInStepsAsync. synced_lyrics (schema v7) is an optional row
 * field, so the format version stays 4.
 */

import { strFromU8, strToU8, unzipSync, Zip, ZipDeflate, ZipPassThrough, zipSync, type Zippable } from 'fflate';

import { getFileNameFromPath, getTakeIdFromFileName, isOriginalAudioFileName, ORIGINAL_AUDIO_BASE_NAME, toSafeFileBaseName } from '@/core/audio-files';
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

/** The one backup kept in the user's folder; each backup replaces it. */
export const FOLDER_BACKUP_FILE_NAME = 'Sediment backup.zip';

/** True for a dated backup name made by createBackupFileName ("sediment-backup-2026-03-14-0930.zip"). */
export function isDatedBackupFileName(fileName: string): boolean {
  return fileName.startsWith(`${BACKUP_FORMAT_ID}-`) && /^\d{4}-\d{2}-\d{2}-\d{4}(?: \(\d+\))?\.zip$/.test(fileName.slice(BACKUP_FORMAT_ID.length + 1));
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
  /** Path inside the backup, e.g. "fragments/<id>/Harbour Lights.mp3". */
  entryPath: string;
  /** The recording's relative path on the phone. */
  audioPath: string;
  /** Its file name on the phone ("original.mp3", "take-<id>.m4a"), used again when restoring. */
  phoneFileName: string;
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

/** Names for a take's file when it has no label. */
const TAKE_KIND_NAMES: Record<string, string> = { take: 'Take', stem: 'Stem', video: 'Video' };

/** The extension of a stored file name ("original.mp3" → ".mp3"), or "" if it has none. */
function getDottedExtension(fileName: string): string {
  return /\.[A-Za-z0-9]{1,5}$/.exec(fileName)?.[0].toLowerCase() ?? '';
}

/**
 * Where every stored recording goes. Each idea keeps its own folder (named by
 * id, so renaming a song never moves the folder) and its files are named
 * after the song: "Harbour Lights.m4a", "Harbour Lights - Vocals.wav". The
 * real extension is kept. Names are unique within a folder (ignoring case,
 * as most cloud drives do) by adding " (2)", " (3)"…
 */
export function getBackupAudioEntries(rows: Pick<BackupRows, 'fragmentRows' | 'takeRows'>): BackupAudioEntry[] {
  const audioEntries: BackupAudioEntry[] = [];
  const titleByFragmentId = new Map(rows.fragmentRows.map((fragmentRow) => [fragmentRow.id, toSafeFileBaseName(fragmentRow.title)]));
  const usedNamesByFragmentId = new Map<string, Set<string>>();

  const claimName = (fragmentId: string, baseName: string, extension: string) => {
    let usedNames = usedNamesByFragmentId.get(fragmentId);
    if (!usedNames) {
      usedNames = new Set();
      usedNamesByFragmentId.set(fragmentId, usedNames);
    }
    let fileName = `${baseName}${extension}`;
    for (let copyNumber = 2; usedNames.has(fileName.toLowerCase()); copyNumber += 1) fileName = `${baseName} (${copyNumber})${extension}`;
    usedNames.add(fileName.toLowerCase());
    return fileName;
  };

  for (const fragmentRow of rows.fragmentRows) {
    if (!fragmentRow.audio_path) continue;
    const phoneFileName = getFileNameFromPath(fragmentRow.audio_path);
    const fileName = claimName(fragmentRow.id, titleByFragmentId.get(fragmentRow.id) ?? ORIGINAL_AUDIO_BASE_NAME, getDottedExtension(phoneFileName));
    audioEntries.push({ entryPath: `fragments/${fragmentRow.id}/${fileName}`, audioPath: fragmentRow.audio_path, phoneFileName, fragmentId: fragmentRow.id, takeId: null });
  }
  // Oldest first, so a take's name doesn't change when another is added.
  const takeRows = [...rows.takeRows].sort((first, second) => first.created_at - second.created_at || first.id.localeCompare(second.id));
  for (const takeRow of takeRows) {
    const phoneFileName = getFileNameFromPath(takeRow.audio_path);
    const songName = titleByFragmentId.get(takeRow.fragment_id) ?? 'Untitled';
    const takeName = toSafeFileBaseName(takeRow.label) ?? TAKE_KIND_NAMES[takeRow.kind ?? 'take'] ?? 'Take';
    const fileName = claimName(takeRow.fragment_id, `${songName} - ${takeName}`, getDottedExtension(phoneFileName));
    audioEntries.push({ entryPath: `fragments/${takeRow.fragment_id}/${fileName}`, audioPath: takeRow.audio_path, phoneFileName, fragmentId: takeRow.fragment_id, takeId: takeRow.id });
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

/** Bytes handed to the ZIP writer at a time; the UI gets a turn between slices. */
const PACK_SLICE_BYTES = 256 * 1024;

/**
 * Builds the same ZIP as packBackup, but one file at a time and in slices,
 * waiting on `yieldAsync` between them so taps and animations keep running
 * while a large library is packed. Recordings are read only when their turn
 * comes (`readAudioBytesAsync`), so they are never all in memory at once
 * beside the ZIP. A recording that can't be read is left out and counted.
 */
export async function packBackupInStepsAsync(options: {
  rows: BackupRows;
  appVersion: string;
  exportedAt: number;
  readAudioBytesAsync: (audioPath: string) => Promise<Uint8Array | null>;
  yieldAsync: () => Promise<void>;
}): Promise<{ zipBytes: Uint8Array; missingCount: number }> {
  const chunks: Uint8Array[] = [];
  let zipError: Error | null = null;
  let isFinished = false;
  const zip = new Zip((error, chunk, isFinal) => {
    if (error) zipError = error;
    else chunks.push(chunk);
    if (isFinal) isFinished = true;
  });

  const textEntries = getBackupTextEntries(options.rows, { appVersion: options.appVersion, exportedAt: options.exportedAt });
  for (const [entryPath, text] of Object.entries(textEntries)) {
    const entry = new ZipDeflate(entryPath, { level: 6 });
    zip.add(entry);
    entry.push(strToU8(text), true);
  }
  let missingCount = 0;
  for (const audioEntry of getBackupAudioEntries(options.rows)) {
    await options.yieldAsync();
    const audioBytes = await options.readAudioBytesAsync(audioEntry.audioPath);
    if (!audioBytes) {
      missingCount += 1;
      continue;
    }
    // Recordings are already compressed: stored as they are (like packBackup's level 0).
    const entry = new ZipPassThrough(audioEntry.entryPath);
    zip.add(entry);
    if (audioBytes.length === 0) entry.push(audioBytes, true);
    for (let offset = 0; offset < audioBytes.length; offset += PACK_SLICE_BYTES) {
      const end = Math.min(offset + PACK_SLICE_BYTES, audioBytes.length);
      entry.push(audioBytes.subarray(offset, end), end === audioBytes.length);
      if (end < audioBytes.length) await options.yieldAsync();
    }
  }
  zip.end();
  if (zipError) throw zipError;
  if (!isFinished) throw new Error('The backup ZIP was not finished.');

  const totalLength = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const zipBytes = new Uint8Array(totalLength);
  let position = 0;
  for (const chunk of chunks) {
    zipBytes.set(chunk, position);
    position += chunk.length;
  }
  return { zipBytes, missingCount };
}

/** Reads only manifest.json from ZIP bytes, or null if it isn't a Sediment backup. Never throws. */
export function readBackupManifest(zipBytes: Uint8Array): BackupManifest | null {
  try {
    const entries = unzipSync(zipBytes, { filter: (file) => file.name === 'manifest.json' });
    const manifestBytes = entries['manifest.json'];
    if (!manifestBytes) return null;
    const manifest = JSON.parse(strFromU8(manifestBytes)) as BackupManifest;
    return manifest.format === BACKUP_FORMAT_ID ? manifest : null;
  } catch {
    return null;
  }
}

/** Copies left beside the folder backup by providers that won't overwrite: "Sediment backup (1).zip". */
export function isDuplicateFolderBackupFileName(fileName: string): boolean {
  return /^Sediment backup \(\d+\)\.zip$/i.test(fileName);
}

/** The library folders kept by 0.1.0 and 0.1.1 ("Sediment library", "Sediment library (2)"), replaced by the one ZIP in 0.1.2. */
export function isLegacyLibraryFolderName(folderName: string): boolean {
  return /^Sediment library(?: \(\d+\))?$/.test(folderName);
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

  // Find each audio entry. v4 names come from db.json (getBackupAudioEntries
  // names them the same way again); older backups use fixed names:
  //   "fragments/<id>/original.<ext>"      → main recording
  //   "fragments/<id>/take-<takeId>.<ext>" → take (only if db.json lists that take for that idea)
  // Restored files take their phone name ("original.mp3"), whatever the backup called them.
  const audioBytesByFragmentId = new Map<string, Uint8Array>();
  const audioFileNameByFragmentId = new Map<string, string>();
  const takeAudioBytesByTakeId = new Map<string, Uint8Array>();
  const takeAudioFileNameByTakeId = new Map<string, string>();
  const fragmentIds = new Set(fragmentRows.map((fragmentRow) => fragmentRow.id));
  const fragmentIdByTakeId = new Map(takeRows.map((takeRow) => [takeRow.id, takeRow.fragment_id]));
  const namedEntriesByPath = new Map(getBackupAudioEntries({ fragmentRows, takeRows }).map((audioEntry) => [audioEntry.entryPath, audioEntry]));
  for (const [entryPath, entryBytes] of Object.entries(zipEntries)) {
    const namedEntry = namedEntriesByPath.get(entryPath);
    if (namedEntry) {
      if (namedEntry.takeId === null) {
        audioBytesByFragmentId.set(namedEntry.fragmentId, entryBytes);
        audioFileNameByFragmentId.set(namedEntry.fragmentId, namedEntry.phoneFileName);
      } else {
        takeAudioBytesByTakeId.set(namedEntry.takeId, entryBytes);
        takeAudioFileNameByTakeId.set(namedEntry.takeId, namedEntry.phoneFileName);
      }
      continue;
    }
    const pathParts = entryPath.split('/');
    if (pathParts.length !== 3 || pathParts[0] !== 'fragments') continue;
    const [, fragmentId, entryFileName] = pathParts;
    if (!fragmentIds.has(fragmentId)) continue;
    if (isOriginalAudioFileName(entryFileName) && !audioBytesByFragmentId.has(fragmentId)) {
      audioBytesByFragmentId.set(fragmentId, entryBytes);
      audioFileNameByFragmentId.set(fragmentId, entryFileName);
      continue;
    }
    const takeId = getTakeIdFromFileName(entryFileName);
    if (takeId && fragmentIdByTakeId.get(takeId) === fragmentId && !takeAudioBytesByTakeId.has(takeId)) {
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
