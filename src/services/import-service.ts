/**
 * services/import-service.ts
 *
 * Imports existing recordings (old voice memos) as fragments.
 *
 * This is a key retention feature (PRODUCT_PLAN §5): imported memos keep their
 * ORIGINAL date where the system provides one, so a memo from last year lands
 * straight in the Abyss and can resurface on day one. The user's first Dive
 * then pays off immediately instead of after three weeks.
 */

import { File } from 'expo-file-system';
import type { SQLiteDatabase } from 'expo-sqlite';

import { createId } from '@/core/ids';
import { getTitleFromFileName } from '@/core/labels';
import { buildNewFragment, insertFragmentAsync } from '@/data/fragment-repository';

import { copyAudioIntoFragmentAsync } from './audio-storage';

/**
 * Lets the user pick one or more audio files and imports them.
 * Returns how many were imported (0 if cancelled).
 */
export async function importAudioFilesAsync(database: SQLiteDatabase): Promise<number> {
  const pickResult = await File.pickFileAsync({ multipleFiles: true, mimeTypes: ['audio/*'] });
  if (pickResult.canceled) return 0;

  const nowMs = Date.now();
  let importedCount = 0;
  for (const sourceFile of pickResult.result) {
    const capturedAt = getOriginalTimestamp(sourceFile, nowMs);
    const fragmentId = createId(capturedAt);
    const audioPath = await copyAudioIntoFragmentAsync(sourceFile, fragmentId);

    const fragment = buildNewFragment(
      {
        kind: 'audio',
        title: getTitleFromFileName(sourceFile.name),
        audioPath,
        // TODO(iteration-6): read the real duration (e.g. with a short-lived audio player).
        durationMs: null,
        isImported: true,
      },
      capturedAt,
      fragmentId
    );
    // The idea was born when it was recorded, but the user only "touched" it today.
    fragment.lastTouchedAt = nowMs;
    await insertFragmentAsync(database, fragment);
    importedCount += 1;
  }
  return importedCount;
}

/**
 * Best guess of when a file was recorded: creation time, else modification time, else now.
 * Future dates (bad clocks) are clamped to now.
 */
function getOriginalTimestamp(sourceFile: File, nowMs: number): number {
  try {
    const fileInfo = sourceFile.info();
    const timestamp = fileInfo.creationTime ?? fileInfo.modificationTime;
    if (typeof timestamp === 'number' && timestamp > 0) return Math.min(timestamp, nowMs);
  } catch {
    // Some providers (e.g. cloud documents) can't report file info; fall through.
  }
  return nowMs;
}
