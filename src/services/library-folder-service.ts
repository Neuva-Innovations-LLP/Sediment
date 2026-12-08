/**
 * services/library-folder-service.ts
 *
 * Keeps the user's whole library in the folder they picked (Google Drive,
 * OneDrive, Dropbox, iCloud Drive, Syncthing, an SD card…): every recording,
 * take, stem and video, each idea's lyrics, and db.json with all the details,
 * playlists and history. The layout is the backup format, unzipped
 * (backup-format.ts), so the folder is readable without Sediment and can be
 * restored on a new phone with "Restore from a library folder".
 *
 *   <picked folder>/Sediment library/
 *   ├── manifest.json
 *   ├── db.json
 *   └── fragments/<fragmentId>/<Song title>.<ext>, <Song title> - <take>.<ext>, lyric.md
 *
 * Renaming a song renames its files here on the next sync.
 *
 * How it stays current: a few seconds after any change in the database, and
 * when the app goes to the background, only the files that changed are
 * written (engines/folder-mirror.ts remembers what was written, with
 * fingerprints) and files for deleted ideas are removed. Recordings are never
 * re-copied unless they changed on the phone.
 *
 * Why the phone keeps its own copy too: playback, recording, editing tags and
 * the database need fast local files that work offline, and cloud folders
 * only accept whole-file writes through the system's document provider.
 * Sediment never goes online itself: the cloud app that owns the folder does
 * the uploading.
 *
 * A file is replaced by deleting it and writing it again (document providers
 * have no atomic rename). If that is interrupted, the fingerprint isn't
 * saved, so the next sync writes it again.
 */

import Constants from 'expo-constants';
import { Directory, File, Paths } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';
import { strToU8 } from 'fflate';
import { AppState } from 'react-native';

import { getAudioMimeType } from '@/core/audio-files';
import { subscribeToDataChanges } from '@/data/data-changes';
import { getAllFragmentsAsync } from '@/data/fragment-repository';
import { getAllImpressionsAsync } from '@/data/impression-repository';
import { getAllPlaylistItemsAsync, getAllPlaylistsAsync } from '@/data/playlist-repository';
import { fragmentToRow, impressionToRow, playlistItemToRow, playlistToRow, takeToRow } from '@/data/row-mappers';
import { getSettingsAsync, setSettingAsync } from '@/data/settings-repository';
import { getAllTakesAsync } from '@/data/take-repository';
import { fingerprintStoredFile, fingerprintText, forgetMissingFolders, planMirror, type MirrorFile, type MirrorRecord } from '@/engines/folder-mirror';

import { getStoredFileStamp, readAudioBytesAsync } from './audio-storage';
import { BackupFormatError, getBackupAudioEntries, getBackupTextEntries, readBackupEntries, type BackupRows } from './backup-format';
import { mergeBackupContentsAsync, type RestoreResult } from './backup-service';

/** The folder Sediment makes inside the one the user picked. */
export const LIBRARY_FOLDER_NAME = 'Sediment library';
/** Wait this long after the last change before writing, so a burst of edits is one sync. */
const SYNC_DELAY_MS = 8000;
/** First sync after the app opens (catches changes made while no folder was reachable). */
const STARTUP_SYNC_DELAY_MS = 4000;
/** Save what was written after every few files, so an interrupted sync doesn't start over. */
const STATE_SAVE_EVERY_FILES = 6;
/** On the phone: what was last written to the folder. */
const STATE_FILE_NAME = 'library-folder-state.json';

/** What one sync did. */
export interface FolderSyncResult {
  writtenCount: number;
  deletedCount: number;
  /** Recordings that are missing on the phone and could not be copied. */
  missingCount: number;
}

/** What the folder should hold for one path. */
type FileSource = { kind: 'text'; text: string } | { kind: 'audio'; audioPath: string };

/** Saved between syncs. */
interface FolderState {
  folderUri: string;
  files: MirrorRecord;
}

// ── One sync at a time ──────────────────────────────────────────────

let runningSync: Promise<FolderSyncResult | null> | null = null;
let isRerunWanted = false;

/**
 * Brings the library folder up to date. Returns null when no folder is set.
 * If a sync is already running, it runs once more when that one ends.
 */
export function syncLibraryFolderAsync(database: SQLiteDatabase): Promise<FolderSyncResult | null> {
  if (runningSync) {
    isRerunWanted = true;
    return runningSync;
  }
  runningSync = (async () => {
    try {
      let result: FolderSyncResult | null;
      do {
        isRerunWanted = false;
        result = await runSyncOnceAsync(database);
      } while (isRerunWanted);
      return result;
    } finally {
      runningSync = null;
    }
  })();
  return runningSync;
}

/**
 * Keeps the folder current while the app runs: syncs shortly after the app
 * opens, a few seconds after each change, and straight away when the app
 * goes to the background. Returns a function that stops it.
 */
export function startLibraryFolderSync(database: SQLiteDatabase): () => void {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  const syncNow = () => {
    if (timeoutId) clearTimeout(timeoutId);
    timeoutId = null;
    syncLibraryFolderAsync(database).catch((caughtError: unknown) => console.warn('[library-folder] sync failed:', caughtError));
  };
  const syncSoon = (delayMs: number) => {
    if (timeoutId) clearTimeout(timeoutId);
    timeoutId = setTimeout(syncNow, delayMs);
  };

  const unsubscribe = subscribeToDataChanges((changedTables) => {
    // The sync records its own time in settings; that alone is not a change to copy.
    if ([...changedTables].every((table) => table === 'settings')) return;
    syncSoon(SYNC_DELAY_MS);
  });
  const appStateSubscription = AppState.addEventListener('change', (appState) => {
    if (appState === 'background' && timeoutId) syncNow();
  });
  syncSoon(STARTUP_SYNC_DELAY_MS);

  return () => {
    if (timeoutId) clearTimeout(timeoutId);
    unsubscribe();
    appStateSubscription.remove();
  };
}

// ── The sync ────────────────────────────────────────────────────────

async function runSyncOnceAsync(database: SQLiteDatabase): Promise<FolderSyncResult | null> {
  const settings = await getSettingsAsync(database);
  const folderUri = settings.backupFolderUri;
  if (!folderUri) return null;

  // What the folder should hold.
  const rows = await getBackupRowsAsync(database);
  const appVersion = Constants.expoConfig?.version ?? 'unknown';
  const textEntries = getBackupTextEntries(rows, { appVersion, exportedAt: Date.now() });
  const sources = new Map<string, FileSource>();
  const desiredFiles: MirrorFile[] = [];
  let missingCount = 0;

  // Recordings first and manifest.json last, so a complete manifest means a complete copy.
  for (const audioEntry of getBackupAudioEntries(rows)) {
    const stamp = getStoredFileStamp(audioEntry.audioPath);
    if (!stamp) {
      missingCount += 1;
      continue;
    }
    sources.set(audioEntry.entryPath, { kind: 'audio', audioPath: audioEntry.audioPath });
    desiredFiles.push({ path: audioEntry.entryPath, fingerprint: fingerprintStoredFile(stamp.sizeBytes, stamp.modifiedAtMs) });
  }
  const databaseJson = textEntries['db.json'];
  for (const [entryPath, text] of Object.entries(textEntries)) {
    if (entryPath === 'manifest.json') continue;
    sources.set(entryPath, { kind: 'text', text });
    desiredFiles.push({ path: entryPath, fingerprint: fingerprintText(text) });
  }
  // The manifest's export time changes every run; only rewrite it when the data did.
  sources.set('manifest.json', { kind: 'text', text: textEntries['manifest.json'] });
  desiredFiles.push({ path: 'manifest.json', fingerprint: fingerprintText(`${appVersion}\n${databaseJson}`) });

  // What was written before, minus anything deleted from the folder since.
  const folders = new FolderTree(new Directory(folderUri));
  let record = readFolderState(folderUri);
  const libraryRoot = folders.find([LIBRARY_FOLDER_NAME]);
  if (!libraryRoot) record = {};
  else {
    const fragmentsFolder = folders.find([LIBRARY_FOLDER_NAME, 'fragments']);
    const existingIdeaFolders = new Set(fragmentsFolder ? folders.listChildren(fragmentsFolder).map((child) => child.name) : []);
    record = forgetMissingFolders(record, existingIdeaFolders);
  }

  const plan = planMirror(desiredFiles, record);
  const fingerprintsByPath = new Map(desiredFiles.map((file) => [file.path, file.fingerprint]));
  let writtenCount = 0;
  for (const entryPath of plan.toWrite) {
    const source = sources.get(entryPath);
    if (!source) continue;
    const bytes = source.kind === 'text' ? strToU8(source.text) : await readAudioBytesAsync(source.audioPath);
    if (!bytes) continue;
    const pathParts = entryPath.split('/');
    const fileName = pathParts.pop() as string;
    const folder = folders.findOrCreate([LIBRARY_FOLDER_NAME, ...pathParts]);
    await folders.replaceFile(folder, fileName, getFolderFileMimeType(fileName), bytes);
    record[entryPath] = fingerprintsByPath.get(entryPath) ?? '';
    writtenCount += 1;
    if (writtenCount % STATE_SAVE_EVERY_FILES === 0) saveFolderState({ folderUri, files: record });
  }

  let deletedCount = 0;
  for (const entryPath of plan.toDelete) {
    const pathParts = entryPath.split('/');
    const fileName = pathParts.pop() as string;
    const folder = folders.find([LIBRARY_FOLDER_NAME, ...pathParts]);
    if (folder) folders.deleteFile(folder, fileName);
    delete record[entryPath];
    deletedCount += 1;
  }
  // Remove the folders of ideas deleted on the phone.
  const keptIdeaIds = new Set(rows.fragmentRows.map((fragmentRow) => fragmentRow.id));
  const fragmentsFolder = folders.find([LIBRARY_FOLDER_NAME, 'fragments']);
  if (fragmentsFolder) {
    for (const child of folders.listChildren(fragmentsFolder)) {
      if (child instanceof Directory && !keptIdeaIds.has(child.name)) folders.deleteChild(fragmentsFolder, child);
    }
  }

  saveFolderState({ folderUri, files: record });
  await setSettingAsync(database, 'lastFolderSyncAt', Date.now());
  return { writtenCount, deletedCount, missingCount };
}

/** Every row the library folder holds. */
async function getBackupRowsAsync(database: SQLiteDatabase): Promise<BackupRows> {
  return {
    fragmentRows: (await getAllFragmentsAsync(database)).map(fragmentToRow),
    impressionRows: (await getAllImpressionsAsync(database)).map(impressionToRow),
    takeRows: (await getAllTakesAsync(database)).map(takeToRow),
    playlistRows: (await getAllPlaylistsAsync(database)).map(playlistToRow),
    playlistItemRows: (await getAllPlaylistItemsAsync(database)).map(playlistItemToRow),
  };
}

// ── Restore ─────────────────────────────────────────────────────────

/**
 * Asks for a library folder (the one picked before, or the "Sediment
 * library" folder inside it) and merges what it holds into the app, like a
 * backup restore: only missing ideas, takes and playlists are added.
 * Returns null if the user cancelled.
 * @throws BackupFormatError if the folder holds no Sediment library.
 */
export async function restoreFromLibraryFolderAsync(database: SQLiteDatabase): Promise<RestoreResult | null> {
  let pickedFolder: Directory;
  try {
    pickedFolder = await Directory.pickDirectoryAsync();
  } catch {
    // The picker throws when the user cancels.
    return null;
  }

  const folders = new FolderTree(pickedFolder);
  const hasManifest = (folder: Directory) => folders.listChildren(folder).some((child) => child instanceof File && child.name === 'manifest.json');
  const libraryRoot = hasManifest(pickedFolder) ? pickedFolder : folders.find([LIBRARY_FOLDER_NAME]);
  if (!libraryRoot || !hasManifest(libraryRoot)) {
    throw new BackupFormatError(`No Sediment library in that folder. Pick the folder you chose before, or the “${LIBRARY_FOLDER_NAME}” folder inside it.`);
  }

  const entries: Record<string, Uint8Array> = {};
  for (const child of folders.listChildren(libraryRoot)) {
    if (child instanceof File && (child.name === 'manifest.json' || child.name === 'db.json')) entries[child.name] = await child.bytes();
  }
  const fragmentsFolder = folders.listChildren(libraryRoot).find((child): child is Directory => child instanceof Directory && child.name === 'fragments');
  for (const ideaFolder of fragmentsFolder ? folders.listChildren(fragmentsFolder) : []) {
    if (!(ideaFolder instanceof Directory)) continue;
    for (const file of folders.listChildren(ideaFolder)) {
      if (file instanceof File) entries[`fragments/${ideaFolder.name}/${file.name}`] = await file.bytes();
    }
  }
  return mergeBackupContentsAsync(database, readBackupEntries(entries));
}

// ── Folder helpers ──────────────────────────────────────────────────

/**
 * Finds and creates folders by path under the picked folder, listing each
 * folder at most once per sync (listing a cloud folder is slow).
 */
class FolderTree {
  private readonly foldersByPath = new Map<string, Directory>();
  private readonly childrenByUri = new Map<string, (Directory | File)[]>();

  constructor(private readonly rootFolder: Directory) {}

  listChildren(folder: Directory): (Directory | File)[] {
    let children = this.childrenByUri.get(folder.uri);
    if (!children) {
      children = folder.list();
      this.childrenByUri.set(folder.uri, children);
    }
    return children;
  }

  /** The folder at `pathParts`, or null if any part is missing. */
  find(pathParts: readonly string[]): Directory | null {
    let folder = this.rootFolder;
    for (let depth = 0; depth < pathParts.length; depth += 1) {
      const key = pathParts.slice(0, depth + 1).join('/');
      const known = this.foldersByPath.get(key);
      if (known) {
        folder = known;
        continue;
      }
      const child = this.listChildren(folder).find((entry): entry is Directory => entry instanceof Directory && entry.name === pathParts[depth]);
      if (!child) return null;
      this.foldersByPath.set(key, child);
      folder = child;
    }
    return folder;
  }

  /** The folder at `pathParts`, creating missing parts. */
  findOrCreate(pathParts: readonly string[]): Directory {
    let folder = this.rootFolder;
    for (let depth = 0; depth < pathParts.length; depth += 1) {
      const found = this.find(pathParts.slice(0, depth + 1));
      if (found) {
        folder = found;
        continue;
      }
      const created = folder.createDirectory(pathParts[depth]);
      this.listChildren(folder).push(created);
      this.childrenByUri.set(created.uri, []);
      this.foldersByPath.set(pathParts.slice(0, depth + 1).join('/'), created);
      folder = created;
    }
    return folder;
  }

  /** Writes a file, replacing one of the same name. */
  async replaceFile(folder: Directory, fileName: string, mimeType: string, bytes: Uint8Array): Promise<void> {
    this.deleteFile(folder, fileName);
    const file = folder.createFile(fileName, mimeType);
    this.listChildren(folder).push(file);
    await file.write(bytes);
  }

  deleteFile(folder: Directory, fileName: string): void {
    const existing = this.listChildren(folder).find((child) => child instanceof File && child.name === fileName);
    if (existing) this.deleteChild(folder, existing);
  }

  deleteChild(folder: Directory, child: Directory | File): void {
    child.delete();
    const children = this.listChildren(folder);
    children.splice(children.indexOf(child), 1);
  }
}

/** MIME type for a file in the library folder (document providers use it to name and preview files). */
function getFolderFileMimeType(fileName: string): string {
  const extension = /\.([A-Za-z0-9]{1,5})$/.exec(fileName)?.[1]?.toLowerCase() ?? '';
  if (extension === 'json') return 'application/json';
  if (extension === 'md') return 'text/markdown';
  const videoTypes: Record<string, string> = { mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v', '3gp': 'video/3gpp', mkv: 'video/x-matroska' };
  // A take's video and an audio "3gp" share an extension; either type keeps the name.
  if (videoTypes[extension] && extension !== '3gp') return videoTypes[extension];
  const audioType = getAudioMimeType(fileName);
  return audioType === 'audio/*' ? 'application/octet-stream' : audioType;
}

function getStateFile(): File {
  return new File(Paths.document, STATE_FILE_NAME);
}

/** What was written to `folderUri` before; empty for a new folder or an unreadable record. */
function readFolderState(folderUri: string): MirrorRecord {
  try {
    const stateFile = getStateFile();
    if (!stateFile.exists) return {};
    const state = JSON.parse(stateFile.textSync()) as FolderState;
    return state.folderUri === folderUri && state.files && typeof state.files === 'object' ? { ...state.files } : {};
  } catch {
    return {};
  }
}

function saveFolderState(state: FolderState): void {
  const stateFile = getStateFile();
  stateFile.create({ overwrite: true });
  stateFile.writeSync(JSON.stringify(state));
}
