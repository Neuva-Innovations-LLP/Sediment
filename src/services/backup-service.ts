/**
 * services/backup-service.ts
 *
 * Backups in the open ZIP format (see backup-format.ts), version 0.1.2 on.
 *
 * Two copies of the user's data, never more:
 * 1. the working copy on the phone (database + recordings), always current;
 * 2. ONE file, "Sediment backup.zip", in the folder the user picked (Google
 *    Drive, iCloud Drive, OneDrive, an SD card…). Their cloud app uploads
 *    it; Sediment never goes online.
 *
 * The ZIP in the folder is replaced, never added to: "Back up now", and the
 * automatic backup after changes, write the same file again. Before 0.1.2 the
 * folder also held an unzipped "Sediment library" tree (one folder per idea,
 * hundreds of files) that was rewritten after every edit. It is deleted once
 * the ZIP has been written, with dated ZIPs and "(1)" copies.
 *
 * Why the old tree went (besides the clutter): each sync listed, deleted and
 * created many files through the system's document provider, and those calls
 * block the JS thread. After an app update the sync record was new, so the
 * first sync rewrote everything and buttons stopped answering for a long
 * time ("buttons randomly stop working after updating"). The ZIP is built in
 * small steps that give the UI a turn (packBackupInStepsAsync), and only the
 * one file is written.
 *
 * Connecting a folder that already holds a Sediment backup (a new phone, or
 * a reinstall) offers to restore it. If the user says no, the backup goes
 * into a new subfolder so the other phone's backup is left alone.
 *
 * Restore MERGES: ideas, takes and playlists already on the phone (same id)
 * are kept as they are; only missing ones are added.
 *
 * Known limit: the ZIP is assembled in memory (recordings are read one at a
 * time). Fine for hundreds of memos.
 */

import Constants from 'expo-constants';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { SQLiteDatabase } from 'expo-sqlite';
import { AppState } from 'react-native';

import { getOriginalAudioFileName } from '@/core/audio-files';
import { subscribeToDataChanges } from '@/data/data-changes';
import { getAllFragmentsAsync, getFragmentAsync, insertFragmentAsync } from '@/data/fragment-repository';
import { getAllImpressionsAsync, insertImpressionAsync } from '@/data/impression-repository';
import { getAllPlaylistItemsAsync, getAllPlaylistsAsync, insertPlaylistAsync, insertPlaylistItemAsync } from '@/data/playlist-repository';
import {
  fragmentToRow,
  impressionToRow,
  playlistItemToRow,
  playlistToRow,
  rowToFragment,
  rowToImpression,
  rowToPlaylist,
  rowToPlaylistItem,
  rowToTake,
  takeToRow,
} from '@/data/row-mappers';
import { getSettingsAsync, setSettingAsync } from '@/data/settings-repository';
import { getAllTakesAsync, getTakeAsync, insertTakeAsync } from '@/data/take-repository';

import { readAudioBytesAsync, writeAudioBytesAsync } from './audio-storage';
import {
  BackupFormatError,
  createBackupFileName,
  FOLDER_BACKUP_FILE_NAME,
  isDatedBackupFileName,
  isDuplicateFolderBackupFileName,
  isLegacyLibraryFolderName,
  packBackupInStepsAsync,
  readBackupEntries,
  readBackupManifest,
  unpackBackup,
  type BackupContents,
  type BackupManifest,
  type BackupRows,
} from './backup-format';
import { pickFilesAsync, releasePickedFiles } from './file-picker';
import { FolderTree } from './folder-tree';

/** Where an export ended up. */
export type ExportResult = { destination: 'folder'; fileName: string; missingCount: number } | { destination: 'share_sheet'; fileName: string; missingCount: number };

/** What a restore did. */
export interface RestoreResult {
  addedCount: number;
  skippedCount: number;
  /** Takes added (to new or existing ideas). */
  addedTakeCount: number;
}

/** A Sediment backup found in a folder. */
export interface FoundBackup {
  kind: 'zip' | 'legacy_folder';
  /** What the backup says about itself, when it could be read. */
  manifest: BackupManifest | null;
}

/** Wait this long after the last change before the automatic backup, so a burst of edits is one write. */
const AUTO_BACKUP_DELAY_MS = 60_000;
/** First automatic backup after the app opens, if changes weren't backed up last time. */
const STARTUP_BACKUP_DELAY_MS = 20_000;
/** On the phone: present while there are changes the folder's ZIP doesn't have yet. */
const PENDING_CHANGES_FILE_NAME = 'backup-pending.json';
/** Records of the pre-0.1.2 library folder sync; deleted once the ZIP is written. */
const LEGACY_STATE_FILE_NAMES = ['library-folder-state.json', 'library-folder-state-v2.json'];

/** Gives taps and animations a turn while a backup is built. */
const yieldToUiAsync = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

// ── Building ─────────────────────────────────────────────────────────

/** Every row a backup holds. */
async function getBackupRowsAsync(database: SQLiteDatabase): Promise<BackupRows> {
  return {
    fragmentRows: (await getAllFragmentsAsync(database)).map(fragmentToRow),
    impressionRows: (await getAllImpressionsAsync(database)).map(impressionToRow),
    takeRows: (await getAllTakesAsync(database)).map(takeToRow),
    playlistRows: (await getAllPlaylistsAsync(database)).map(playlistToRow),
    playlistItemRows: (await getAllPlaylistItemsAsync(database)).map(playlistItemToRow),
  };
}

async function buildBackupZipAsync(database: SQLiteDatabase, exportedAt: number): Promise<{ zipBytes: Uint8Array; missingCount: number }> {
  return packBackupInStepsAsync({
    rows: await getBackupRowsAsync(database),
    appVersion: Constants.expoConfig?.version ?? 'unknown',
    exportedAt,
    readAudioBytesAsync,
    yieldAsync: yieldToUiAsync,
  });
}

/** The folder the backup ZIP lives in, made if missing. */
function getBackupTargetFolder(folders: FolderTree, folderName: string | null): Directory {
  return folderName ? folders.findOrCreate([folderName]) : folders.rootFolder;
}

// ── One backup at a time ─────────────────────────────────────────────

let runningBackup: Promise<ExportResult | null> | null = null;

/**
 * Writes the ZIP into the chosen folder, replacing the one there, then tidies
 * what older versions left. Returns null when no folder is set. If a backup
 * is already running, waits for it and returns its result.
 */
export function writeFolderBackupAsync(database: SQLiteDatabase): Promise<ExportResult | null> {
  if (runningBackup) return runningBackup;
  runningBackup = (async () => {
    try {
      const settings = await getSettingsAsync(database);
      if (!settings.backupFolderUri) return null;
      const exportedAt = Date.now();
      // Cleared first: a change made while the ZIP is built marks it again.
      clearPendingChanges();
      let built: { zipBytes: Uint8Array; missingCount: number };
      try {
        built = await buildBackupZipAsync(database, exportedAt);
        const folders = new FolderTree(new Directory(settings.backupFolderUri));
        const targetFolder = getBackupTargetFolder(folders, settings.backupFolderName);
        // replaceFile waits for the write, so the backup is complete before it's reported as saved.
        await folders.replaceFile(targetFolder, FOLDER_BACKUP_FILE_NAME, 'application/zip', built.zipBytes);
        removeLeftovers(folders, targetFolder);
      } catch (caughtError) {
        markPendingChanges();
        throw caughtError;
      }
      deleteLegacyStateFiles();
      await setSettingAsync(database, 'lastBackupAt', exportedAt);
      return { destination: 'folder' as const, fileName: FOLDER_BACKUP_FILE_NAME, missingCount: built.missingCount };
    } finally {
      runningBackup = null;
    }
  })();
  return runningBackup;
}

/**
 * "Back up now": into the folder when one is chosen, else a dated ZIP handed
 * to the share sheet (so the user picks where it goes).
 */
export async function exportBackupAsync(database: SQLiteDatabase): Promise<ExportResult> {
  const folderResult = await writeFolderBackupAsync(database);
  if (folderResult) return folderResult;

  const exportedAt = Date.now();
  const { zipBytes, missingCount } = await buildBackupZipAsync(database, exportedAt);
  const fileName = createBackupFileName(exportedAt);
  const cacheFile = new File(Paths.cache, fileName);
  cacheFile.create({ overwrite: true });
  await cacheFile.write(zipBytes);
  try {
    await Sharing.shareAsync(cacheFile.uri, { mimeType: 'application/zip', dialogTitle: 'Save your Sediment backup' });
  } finally {
    // The share sheet has made its own copy (or was closed); don't keep a second one here.
    try {
      cacheFile.delete();
    } catch {
      // The system clears the cache anyway.
    }
  }
  await setSettingAsync(database, 'lastBackupAt', exportedAt);
  return { destination: 'share_sheet', fileName, missingCount };
}

/**
 * Removes, beside the new ZIP: dated ZIPs (0.1.0), "(1)" copies, and the
 * "Sediment library" folders of 0.1.0 and 0.1.1. Only folders that look like
 * Sediment's own (they hold manifest.json or fragments/) are deleted. Never throws.
 */
function removeLeftovers(folders: FolderTree, targetFolder: Directory): void {
  const foldersToTidy = targetFolder === folders.rootFolder ? [targetFolder] : [folders.rootFolder, targetFolder];
  for (const folder of foldersToTidy) {
    let children: (Directory | File)[];
    try {
      children = [...folders.listChildren(folder)];
    } catch {
      continue;
    }
    for (const child of children) {
      const name = folders.nameOf(child);
      try {
        if (child instanceof File && (isDatedBackupFileName(name) || isDuplicateFolderBackupFileName(name))) folders.deleteChild(folder, child);
        if (child instanceof Directory && isLegacyLibraryFolderName(name) && isSedimentLibraryFolder(folders, child)) folders.deleteChild(folder, child);
      } catch (caughtError) {
        console.warn(`[backup] couldn't remove ${name}:`, caughtError);
      }
    }
  }
}

function isSedimentLibraryFolder(folders: FolderTree, folder: Directory): boolean {
  return folders.findChild(folder, 'manifest.json') instanceof File || folders.findChild(folder, 'fragments') instanceof Directory;
}

function deleteLegacyStateFiles(): void {
  for (const fileName of LEGACY_STATE_FILE_NAMES) {
    try {
      const stateFile = new File(Paths.document, fileName);
      if (stateFile.exists) stateFile.delete();
    } catch {
      // Harmless if it stays.
    }
  }
}

// ── Automatic backup ─────────────────────────────────────────────────

function getPendingChangesFile(): File {
  return new File(Paths.document, PENDING_CHANGES_FILE_NAME);
}

let isPendingKnown = false;

/** Notes that the folder's ZIP is behind (kept on disk, so a closed app still catches up next time). */
function markPendingChanges(): void {
  if (isPendingKnown) return;
  isPendingKnown = true;
  try {
    const pendingFile = getPendingChangesFile();
    if (!pendingFile.exists) {
      pendingFile.create({ overwrite: true });
      pendingFile.writeSync(JSON.stringify({ since: Date.now() }));
    }
  } catch {
    // Without the file, the next change marks it again.
  }
}

function clearPendingChanges(): void {
  isPendingKnown = false;
  try {
    const pendingFile = getPendingChangesFile();
    if (pendingFile.exists) pendingFile.delete();
  } catch {
    // The next backup clears it.
  }
}

function hasPendingChanges(): boolean {
  try {
    return isPendingKnown || getPendingChangesFile().exists;
  } catch {
    return isPendingKnown;
  }
}

/**
 * Keeps the folder's ZIP current while the app runs: a minute after the last
 * change, and straight away when the app goes to the background with changes
 * not yet saved. Also catches up shortly after opening. Returns a function
 * that stops it. Does nothing (cheaply) while no folder is chosen.
 */
export function startAutomaticBackup(database: SQLiteDatabase): () => void {
  let timeoutId: ReturnType<typeof setTimeout> | null = null;

  const backUpNow = () => {
    if (timeoutId) clearTimeout(timeoutId);
    timeoutId = null;
    if (!hasPendingChanges()) return;
    writeFolderBackupAsync(database).catch((caughtError: unknown) => console.warn('[backup] automatic backup failed:', caughtError));
  };
  const backUpSoon = (delayMs: number) => {
    if (timeoutId) clearTimeout(timeoutId);
    timeoutId = setTimeout(backUpNow, delayMs);
  };

  const unsubscribe = subscribeToDataChanges((changedTables) => {
    // Recording the backup time is not itself a change to back up.
    if ([...changedTables].every((table) => table === 'settings')) return;
    markPendingChanges();
    backUpSoon(AUTO_BACKUP_DELAY_MS);
  });
  const appStateSubscription = AppState.addEventListener('change', (appState) => {
    if (appState === 'background' && hasPendingChanges()) backUpNow();
  });
  if (hasPendingChanges()) backUpSoon(STARTUP_BACKUP_DELAY_MS);

  return () => {
    if (timeoutId) clearTimeout(timeoutId);
    unsubscribe();
    appStateSubscription.remove();
  };
}

// ── Choosing a folder ────────────────────────────────────────────────

/** What picking a folder found. */
export type FolderChoice = { status: 'cancelled' } | { status: 'picked'; folderUri: string; foundBackup: FoundBackup | null };

/** Lets the user pick a folder and looks for a Sediment backup already in it. Saves nothing yet. */
export async function pickBackupFolderAsync(): Promise<FolderChoice> {
  let pickedDirectory: Directory;
  try {
    pickedDirectory = await Directory.pickDirectoryAsync();
  } catch {
    // The picker throws when the user cancels.
    return { status: 'cancelled' };
  }
  await yieldToUiAsync();
  return { status: 'picked', folderUri: pickedDirectory.uri, foundBackup: await findBackupInFolderAsync(new FolderTree(pickedDirectory)) };
}

/** A backup ZIP in the folder, else a pre-0.1.2 "Sediment library" folder, else null. Never throws. */
async function findBackupInFolderAsync(folders: FolderTree): Promise<FoundBackup | null> {
  try {
    const zipFile = findBackupZip(folders, folders.rootFolder);
    if (zipFile) return { kind: 'zip', manifest: readBackupManifest(await zipFile.bytes()) };
    const legacyRoot = findLegacyLibraryRoot(folders);
    if (legacyRoot) {
      const manifestFile = folders.findChild(legacyRoot, 'manifest.json');
      const manifest = manifestFile instanceof File ? parseManifestText(await manifestFile.text()) : null;
      return { kind: 'legacy_folder', manifest };
    }
  } catch (caughtError) {
    console.warn('[backup] looking in the folder failed:', caughtError);
  }
  return null;
}

function findBackupZip(folders: FolderTree, folder: Directory): File | null {
  const child = folders.findChild(folder, FOLDER_BACKUP_FILE_NAME);
  return child instanceof File ? child : null;
}

/** The picked folder itself when it is a library folder, else its "Sediment library" child. */
function findLegacyLibraryRoot(folders: FolderTree): Directory | null {
  if (folders.findChild(folders.rootFolder, 'manifest.json') instanceof File) return folders.rootFolder;
  const libraryFolder = folders.find(['Sediment library']);
  return libraryFolder && folders.findChild(libraryFolder, 'manifest.json') instanceof File ? libraryFolder : null;
}

function parseManifestText(text: string): BackupManifest | null {
  try {
    const manifest = JSON.parse(text) as BackupManifest;
    return manifest.format === 'sediment-backup' ? manifest : null;
  } catch {
    return null;
  }
}

/**
 * Starts using a picked folder. With `shouldRestore`, the backup found there
 * is merged into the app first, and later backups replace it. Without, when
 * a backup was found, a new subfolder ("Sediment 2026-12-09") is made for
 * this phone so that backup is kept. Then the ZIP is written.
 */
export async function connectBackupFolderAsync(
  database: SQLiteDatabase,
  choice: Extract<FolderChoice, { status: 'picked' }>,
  shouldRestore: boolean
): Promise<{ restoreResult: RestoreResult | null; backupResult: ExportResult | null }> {
  let restoreResult: RestoreResult | null = null;
  let folderName: string | null = null;
  if (choice.foundBackup && shouldRestore) {
    restoreResult = await restoreFromFolderTreeAsync(database, new FolderTree(new Directory(choice.folderUri)));
  } else if (choice.foundBackup) {
    folderName = createNewBackupFolderName(Date.now());
  }
  await setSettingAsync(database, 'backupFolderUri', choice.folderUri);
  await setSettingAsync(database, 'backupFolderName', folderName);
  markPendingChanges();
  const backupResult = await writeFolderBackupAsync(database);
  return { restoreResult, backupResult };
}

/** "Sediment 2026-12-09", for a phone that starts its own backup beside another one. */
export function createNewBackupFolderName(nowMs: number): string {
  const date = new Date(nowMs);
  const twoDigits = (value: number) => value.toString().padStart(2, '0');
  return `Sediment ${date.getFullYear()}-${twoDigits(date.getMonth() + 1)}-${twoDigits(date.getDate())} ${twoDigits(date.getHours())}${twoDigits(date.getMinutes())}`;
}

/** Forgets the chosen backup folder (backups go back to the share sheet). Files there are kept. */
export async function clearBackupFolderAsync(database: SQLiteDatabase): Promise<void> {
  await setSettingAsync(database, 'backupFolderUri', null);
  await setSettingAsync(database, 'backupFolderName', null);
  clearPendingChanges();
}

// ── Restore ──────────────────────────────────────────────────────────

/**
 * Asks the user for a backup ZIP and merges it into the app.
 * Returns null if the user cancelled the picker.
 * @throws BackupFormatError if the file isn't a valid backup.
 */
export async function restoreBackupAsync(database: SQLiteDatabase): Promise<RestoreResult | null> {
  const pickedFiles = await pickFilesAsync({ mimeTypes: ['application/zip', 'application/x-zip-compressed', 'application/octet-stream'] });
  if (!pickedFiles) return null;
  try {
    const zipBytes = await pickedFiles[0].file.bytes();
    await yieldToUiAsync();
    return await mergeBackupContentsAsync(database, unpackBackup(zipBytes));
  } finally {
    releasePickedFiles(pickedFiles);
  }
}

/**
 * Asks for a folder holding a backup ("Sediment backup.zip", or a library
 * folder from 0.1.1) and merges it. Returns null if the user cancelled.
 * @throws BackupFormatError if the folder holds no Sediment backup.
 */
export async function restoreFromFolderAsync(database: SQLiteDatabase): Promise<RestoreResult | null> {
  let pickedFolder: Directory;
  try {
    pickedFolder = await Directory.pickDirectoryAsync();
  } catch {
    return null;
  }
  return restoreFromFolderTreeAsync(database, new FolderTree(pickedFolder));
}

async function restoreFromFolderTreeAsync(database: SQLiteDatabase, folders: FolderTree): Promise<RestoreResult> {
  const zipFile = findBackupZip(folders, folders.rootFolder);
  if (zipFile) {
    const zipBytes = await zipFile.bytes();
    await yieldToUiAsync();
    return mergeBackupContentsAsync(database, unpackBackup(zipBytes));
  }
  const libraryRoot = findLegacyLibraryRoot(folders);
  if (!libraryRoot) {
    throw new BackupFormatError(`No Sediment backup in that folder. Pick the folder that holds “${FOLDER_BACKUP_FILE_NAME}”.`);
  }
  // A pre-0.1.2 library folder: the backup layout, unzipped.
  const entries: Record<string, Uint8Array> = {};
  for (const child of folders.listChildren(libraryRoot)) {
    const childName = folders.nameOf(child);
    if (child instanceof File && (childName === 'manifest.json' || childName === 'db.json')) entries[childName] = await child.bytes();
  }
  const fragmentsChild = folders.findChild(libraryRoot, 'fragments');
  for (const ideaFolder of fragmentsChild instanceof Directory ? folders.listChildren(fragmentsChild) : []) {
    if (!(ideaFolder instanceof Directory)) continue;
    await yieldToUiAsync();
    for (const file of folders.listChildren(ideaFolder)) {
      if (file instanceof File) entries[`fragments/${folders.nameOf(ideaFolder)}/${folders.nameOf(file)}`] = await file.bytes();
    }
  }
  return mergeBackupContentsAsync(database, readBackupEntries(entries));
}

/**
 * Merges backup contents into the app.
 * Only what's missing on the phone is added; nothing is overwritten.
 */
export async function mergeBackupContentsAsync(database: SQLiteDatabase, backupContents: BackupContents): Promise<RestoreResult> {
  let addedCount = 0;
  let skippedCount = 0;
  let addedTakeCount = 0;
  await database.withTransactionAsync(async () => {
    for (const fragmentRow of backupContents.fragmentRows) {
      const existingFragment = await getFragmentAsync(database, fragmentRow.id);
      if (existingFragment) {
        skippedCount += 1;
        continue;
      }
      const restoredFragment = rowToFragment(fragmentRow);
      const audioBytes = backupContents.audioBytesByFragmentId.get(fragmentRow.id);
      // Re-derive the path on this phone; never trust a path from a file.
      const audioFileName = backupContents.audioFileNameByFragmentId?.get(fragmentRow.id) ?? getOriginalAudioFileName();
      restoredFragment.audioPath = audioBytes ? await writeAudioBytesAsync(audioBytes, fragmentRow.id, audioFileName) : null;
      await insertFragmentAsync(database, restoredFragment);
      addedCount += 1;
    }
    for (const impressionRow of backupContents.impressionRows) {
      // OR IGNORE: impressions already present (or for skipped fragments' history) are left as they are.
      // Impressions whose fragment is missing would break the foreign key, so skip them.
      if (!(await getFragmentAsync(database, impressionRow.fragment_id))) continue;
      await insertImpressionAsync(database, rowToImpression(impressionRow), true);
    }
    for (const takeRow of backupContents.takeRows) {
      // A take needs its idea on the phone and audio in the backup; existing takes are left alone.
      if (await getTakeAsync(database, takeRow.id)) continue;
      if (!(await getFragmentAsync(database, takeRow.fragment_id))) continue;
      const takeBytes = backupContents.takeAudioBytesByTakeId.get(takeRow.id);
      const takeFileName = backupContents.takeAudioFileNameByTakeId?.get(takeRow.id);
      if (!takeBytes || !takeFileName) continue;
      const restoredTake = rowToTake(takeRow);
      // Re-derive the path on this phone; never trust a path from a file.
      restoredTake.audioPath = await writeAudioBytesAsync(takeBytes, takeRow.fragment_id, takeFileName);
      await insertTakeAsync(database, restoredTake);
      addedTakeCount += 1;
    }
    for (const playlistRow of backupContents.playlistRows ?? []) {
      await insertPlaylistAsync(database, rowToPlaylist(playlistRow), true);
    }
    for (const playlistItemRow of backupContents.playlistItemRows ?? []) {
      // Only items whose idea (and take, if any) made it onto the phone.
      if (!(await getFragmentAsync(database, playlistItemRow.fragment_id))) continue;
      if (playlistItemRow.take_id !== null && !(await getTakeAsync(database, playlistItemRow.take_id))) continue;
      await insertPlaylistItemAsync(database, rowToPlaylistItem(playlistItemRow), true);
    }
  });

  return { addedCount, skippedCount, addedTakeCount };
}
