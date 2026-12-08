/**
 * services/backup-service.ts
 *
 * Export and restore of the open-format backup ZIP (see backup-format.ts).
 *
 * Export goes to the folder the user picked once (e.g. a Google Drive / iCloud
 * Drive / Syncthing folder: their sync app moves it, Sediment never touches the
 * network), or to the system share sheet when no folder is set. The same
 * folder also holds the always-current library copy
 * (library-folder-service.ts). In the folder there is one backup,
 * "Sediment backup.zip": each new backup replaces it, and dated backups left
 * by earlier versions are removed once the new one is saved.
 *
 * Restore MERGES: ideas, takes and playlists already on the phone (same id) are kept as
 * they are, only missing ones are added. Nothing on the phone is ever overwritten.
 *
 * Known limit (MVP): the whole ZIP is built in memory. Fine for hundreds of
 * memos; a streaming writer is planned for very large archives.
 */

import Constants from 'expo-constants';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';
import type { SQLiteDatabase } from 'expo-sqlite';

import { getOriginalAudioFileName } from '@/core/audio-files';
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
import { getAllTakesAsync, getTakeAsync, insertTakeAsync } from '@/data/take-repository';
import { getSettingsAsync, setSettingAsync } from '@/data/settings-repository';

import { readAudioBytesAsync, writeAudioBytesAsync } from './audio-storage';
import { createBackupFileName, FOLDER_BACKUP_FILE_NAME, isDatedBackupFileName, packBackup, unpackBackup, type BackupContents } from './backup-format';
import { FolderTree } from './folder-tree';

/** Where an export ended up. */
export type ExportResult = { destination: 'folder'; fileName: string } | { destination: 'share_sheet'; fileName: string };

/** What a restore did. */
export interface RestoreResult {
  addedCount: number;
  skippedCount: number;
  /** Takes added (to new or existing ideas). */
  addedTakeCount: number;
}

/** Builds the backup ZIP and saves or shares it. Records the backup time on success. */
export async function exportBackupAsync(database: SQLiteDatabase): Promise<ExportResult> {
  const exportedAt = Date.now();
  const fragments = await getAllFragmentsAsync(database);
  const impressions = await getAllImpressionsAsync(database);

  const audioBytesByFragmentId = new Map<string, Uint8Array>();
  for (const fragment of fragments) {
    if (!fragment.audioPath) continue;
    const audioBytes = await readAudioBytesAsync(fragment.audioPath);
    if (audioBytes) audioBytesByFragmentId.set(fragment.id, audioBytes);
  }

  const takes = await getAllTakesAsync(database);
  const takeAudioBytesByTakeId = new Map<string, Uint8Array>();
  for (const take of takes) {
    const takeBytes = await readAudioBytesAsync(take.audioPath);
    if (takeBytes) takeAudioBytesByTakeId.set(take.id, takeBytes);
  }

  const zipBytes = packBackup({
    fragmentRows: fragments.map(fragmentToRow),
    impressionRows: impressions.map(impressionToRow),
    audioBytesByFragmentId,
    takeRows: takes.map(takeToRow),
    takeAudioBytesByTakeId,
    playlistRows: (await getAllPlaylistsAsync(database)).map(playlistToRow),
    playlistItemRows: (await getAllPlaylistItemsAsync(database)).map(playlistItemToRow),
    appVersion: Constants.expoConfig?.version ?? 'unknown',
    exportedAt,
  });
  const settings = await getSettingsAsync(database);
  let exportResult: ExportResult;
  if (settings.backupFolderUri) {
    // Write straight into the user's chosen folder, replacing the last backup.
    const folders = new FolderTree(new Directory(settings.backupFolderUri));
    // replaceFile waits for the write, so the backup is complete before it's reported as saved.
    await folders.replaceFile(folders.rootFolder, FOLDER_BACKUP_FILE_NAME, 'application/zip', zipBytes);
    // Dated backups from earlier versions: the new one has everything they had.
    for (const child of [...folders.listChildren(folders.rootFolder)]) {
      if (child instanceof File && isDatedBackupFileName(folders.nameOf(child))) folders.deleteChild(folders.rootFolder, child);
    }
    exportResult = { destination: 'folder', fileName: FOLDER_BACKUP_FILE_NAME };
  } else {
    // No folder chosen: write to cache and let the user pick where it goes (dated, so saved copies stay apart).
    const fileName = createBackupFileName(exportedAt);
    const cacheFile = new File(Paths.cache, fileName);
    cacheFile.create({ overwrite: true });
    await cacheFile.write(zipBytes);
    await Sharing.shareAsync(cacheFile.uri, { mimeType: 'application/zip', dialogTitle: 'Save your Sediment backup' });
    exportResult = { destination: 'share_sheet', fileName };
  }

  await setSettingAsync(database, 'lastBackupAt', exportedAt);
  return exportResult;
}

/** Lets the user pick a folder that future backups are written to. Returns its URI, or null if cancelled. */
export async function chooseBackupFolderAsync(database: SQLiteDatabase): Promise<string | null> {
  try {
    const pickedDirectory = await Directory.pickDirectoryAsync();
    await setSettingAsync(database, 'backupFolderUri', pickedDirectory.uri);
    return pickedDirectory.uri;
  } catch {
    // The picker throws when the user cancels.
    return null;
  }
}

/** Forgets the chosen backup folder (exports go back to the share sheet). */
export async function clearBackupFolderAsync(database: SQLiteDatabase): Promise<void> {
  await setSettingAsync(database, 'backupFolderUri', null);
}

/**
 * Asks the user for a backup ZIP and merges it into the app.
 * Returns null if the user cancelled the picker.
 * @throws BackupFormatError if the file isn't a valid backup.
 */
export async function restoreBackupAsync(database: SQLiteDatabase): Promise<RestoreResult | null> {
  const pickResult = await File.pickFileAsync({ mimeTypes: ['application/zip', 'application/octet-stream'] });
  if (pickResult.canceled) return null;
  return mergeBackupContentsAsync(database, unpackBackup(await pickResult.result.bytes()));
}

/**
 * Merges backup contents (from a ZIP or a library folder) into the app.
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
