/**
 * services/import-service.ts
 *
 * Imports existing recordings (old voice memos) as fragments.
 *
 * This is a key retention feature (PRODUCT_PLAN §5): imported memos keep their
 * ORIGINAL date where the system provides one, so a memo from last year lands
 * straight in the Abyss and can resurface on day one. The user's first Dive
 * then pays off immediately instead of after three weeks.
 *
 * Each file is: copied (keeping its real extension) → checked non-empty →
 * probed with a silent player (decodable? how long?) → saved. Files that fail
 * any step are cleaned up and reported by name instead of becoming silent,
 * unplayable ideas.
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import { getAudioFileExtension, normalizeFileTimestamp } from '@/core/audio-files';
import { createId } from '@/core/ids';
import { getTitleFromFileName } from '@/core/labels';
import { buildNewFragment, insertFragmentAsync } from '@/data/fragment-repository';

import { getAudioMetadataAsync } from './audio-metadata';
import { probeAudioFileAsync } from './audio-probe';
import { copyAudioIntoFragmentAsync, deleteFragmentFiles, getAudioFileUri } from './audio-storage';
import { pickFilesAsync, releasePickedFiles, type PickedFile } from './file-picker';

/** Outcome of an import run. */
export interface ImportResult {
  importedCount: number;
  /** Files that couldn't be imported, with a short reason each. */
  failedFiles: { fileName: string; reason: string }[];
}

/**
 * Lets the user pick one or more audio files and imports them.
 * Returns null if the user cancelled the picker.
 */
export async function importAudioFilesAsync(database: SQLiteDatabase): Promise<ImportResult | null> {
  const pickedFiles = await pickFilesAsync({ mimeTypes: ['audio/*'], isMultiple: true });
  if (!pickedFiles) return null;
  try {
    return await importPickedFilesAsync(database, pickedFiles);
  } finally {
    releasePickedFiles(pickedFiles);
  }
}

/** Imports files already picked (copied to the cache by the picker). */
async function importPickedFilesAsync(database: SQLiteDatabase, pickedFiles: PickedFile[]): Promise<ImportResult> {

  const nowMs = Date.now();
  const importResult: ImportResult = { importedCount: 0, failedFiles: [] };

  for (const pickedFile of pickedFiles) {
    const { file: sourceFile, name: fileName } = pickedFile;
    const capturedAt = getOriginalTimestamp(pickedFile, nowMs);
    const fragmentId = createId(capturedAt);
    try {
      const extension = getAudioFileExtension(fileName, pickedFile.mimeType);
      const audioPath = await copyAudioIntoFragmentAsync(sourceFile, fragmentId, extension);

      const probeResult = await probeAudioFileAsync(getAudioFileUri(audioPath));
      if (!probeResult.isPlayable) {
        console.warn(`[import] ${fileName} can't be decoded: ${probeResult.errorMessage}`);
        deleteFragmentFiles(fragmentId);
        importResult.failedFiles.push({ fileName, reason: 'this phone can’t play this audio format' });
        continue;
      }

      // Tags written by a DAW or another app give a better title, and key and tempo for free.
      const metadata = await getAudioMetadataAsync(audioPath);
      const fragment = buildNewFragment(
        {
          kind: 'audio',
          title: metadata?.title ?? getTitleFromFileName(fileName),
          audioPath,
          durationMs: probeResult.durationMs,
          isImported: true,
        },
        capturedAt,
        fragmentId
      );
      // The idea was born when it was recorded, but the user only "touched" it today.
      fragment.lastTouchedAt = nowMs;
      fragment.musicalKey = metadata?.musicalKey ?? null;
      fragment.tempoBpm = metadata?.tempoBpm ?? null;
      // The rest of the tags become the song's own details, editable on its page
      // (and written back into the file from there).
      fragment.artist = metadata?.artist ?? null;
      fragment.albumArtist = metadata?.albumArtist ?? null;
      fragment.album = metadata?.album ?? null;
      fragment.releaseYear = metadata?.year ?? null;
      fragment.genre = metadata?.genre ?? null;
      fragment.composer = metadata?.composer ?? null;
      fragment.comment = metadata?.comment ?? null;
      if (metadata?.lyrics) {
        fragment.body = metadata.lyrics;
        fragment.kind = 'mixed';
      }
      await insertFragmentAsync(database, fragment);
      importResult.importedCount += 1;
    } catch (caughtError) {
      console.warn(`[import] ${fileName} failed:`, caughtError);
      deleteFragmentFiles(fragmentId);
      importResult.failedFiles.push({ fileName, reason: 'the file couldn’t be read' });
    }
  }
  return importResult;
}

/**
 * Best guess of when a file was recorded: the provider's last-modified time
 * (the picker's cached copy is brand new, so its own dates mean nothing),
 * normalised (seconds vs ms, implausible or future dates) by normalizeFileTimestamp.
 */
function getOriginalTimestamp(pickedFile: PickedFile, nowMs: number): number {
  return normalizeFileTimestamp(pickedFile.lastModifiedAt, nowMs);
}
