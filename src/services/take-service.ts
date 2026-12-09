/**
 * services/take-service.ts
 *
 * Attaching recordings to an existing idea, so a lyric sheet can hold every
 * sung or played version of it.
 *
 * Rule: an idea with no recording yet gets the new audio as its MAIN recording
 * (Fragment.audioPath, so it can be played on resurface cards and in Listen).
 * An idea that already has one gets a Take.
 *
 * Sources: a fresh recording from the capture screen, or an audio file picked
 * from the phone. Picked files are probed like imports, so an undecodable file
 * is reported instead of attached.
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import {
  getAudioFileExtension,
  getLabelFromFileName,
  getOriginalAudioFileName,
  getTakeAudioFileName,
  getVideoFileExtension,
} from '@/core/audio-files';
import { createId } from '@/core/ids';
import type { Fragment, FragmentKind, Take } from '@/core/types';
import { updateFragmentAsync } from '@/data/fragment-repository';
import { deleteTakeAsync, insertTakeAsync } from '@/data/take-repository';

import { getAudioMetadataAsync } from './audio-metadata';
import { probeAudioFileAsync } from './audio-probe';
import { copyAudioIntoFragmentAsync, deleteAudioFile, getAudioFileUri, saveRecordingAsync } from './audio-storage';
import { pickFilesAsync, releasePickedFiles, type PickedFile } from './file-picker';

/** Outcome of attaching a picked file. */
export type AttachFileResult =
  | { status: 'attached'; isMainRecording: boolean }
  | { status: 'cancelled' }
  | { status: 'failed'; reason: string };

/** Kind of an idea once it has audio: 'mixed' if it also has text. */
function getKindWithAudio(fragment: Fragment): FragmentKind {
  return fragment.body ? 'mixed' : 'audio';
}

/**
 * Attaches a finished recording (temporary recorder file) to an idea.
 * Returns true if it became the main recording, false if it was saved as a take.
 */
export async function attachRecordingAsync(
  database: SQLiteDatabase,
  fragment: Fragment,
  temporaryRecordingUri: string,
  durationMs: number,
  label: string
): Promise<boolean> {
  const nowMs = Date.now();
  if (!fragment.audioPath) {
    const audioPath = await saveRecordingAsync(temporaryRecordingUri, fragment.id, getOriginalAudioFileName());
    await updateFragmentAsync(database, fragment.id, { audioPath, durationMs, kind: getKindWithAudio(fragment), lastTouchedAt: nowMs });
    return true;
  }
  const takeId = createId(nowMs);
  const audioPath = await saveRecordingAsync(temporaryRecordingUri, fragment.id, getTakeAudioFileName(takeId));
  await insertTakeAsync(database, {
    id: takeId,
    fragmentId: fragment.id,
    audioPath,
    durationMs,
    createdAt: nowMs,
    label: label.trim() || null,
    kind: 'take',
  });
  await updateFragmentAsync(database, fragment.id, { lastTouchedAt: nowMs });
  return false;
}

/** Lets the user pick one audio file and attaches it to an idea. */
export async function attachAudioFileAsync(database: SQLiteDatabase, fragment: Fragment): Promise<AttachFileResult> {
  const pickedFiles = await pickFilesAsync({ mimeTypes: ['audio/*'] });
  if (!pickedFiles) return { status: 'cancelled' };
  try {
    return await attachPickedAudioAsync(database, fragment, pickedFiles[0]);
  } finally {
    releasePickedFiles(pickedFiles);
  }
}

/** Attaches one picked audio file (main recording or a take). */
async function attachPickedAudioAsync(database: SQLiteDatabase, fragment: Fragment, pickedFile: PickedFile): Promise<AttachFileResult> {
  const { file: sourceFile, name: fileName } = pickedFile;

  const nowMs = Date.now();
  const extension = getAudioFileExtension(fileName, pickedFile.mimeType);
  const isMainRecording = !fragment.audioPath;
  const takeId = createId(nowMs);
  const audioFileName = isMainRecording ? getOriginalAudioFileName(extension) : getTakeAudioFileName(takeId, extension);

  let audioPath: string | null = null;
  try {
    audioPath = await copyAudioIntoFragmentAsync(sourceFile, fragment.id, extension, audioFileName);
    const probeResult = await probeAudioFileAsync(getAudioFileUri(audioPath));
    if (!probeResult.isPlayable) {
      console.warn(`[take] ${fileName} can't be decoded: ${probeResult.errorMessage}`);
      deleteAudioFile(audioPath);
      return { status: 'failed', reason: 'This phone can’t play that audio format.' };
    }
    if (isMainRecording) {
      // A key or tempo in the file's tags fills the idea's own, if it has none yet.
      const metadata = await getAudioMetadataAsync(audioPath);
      await updateFragmentAsync(database, fragment.id, {
        audioPath,
        durationMs: probeResult.durationMs,
        kind: getKindWithAudio(fragment),
        lastTouchedAt: nowMs,
        musicalKey: fragment.musicalKey ?? metadata?.musicalKey ?? null,
        tempoBpm: fragment.tempoBpm ?? metadata?.tempoBpm ?? null,
      });
    } else {
      await insertTakeAsync(database, {
        id: takeId,
        fragmentId: fragment.id,
        audioPath,
        durationMs: probeResult.durationMs,
        createdAt: nowMs,
        label: getLabelFromFileName(fileName),
        kind: 'take',
      });
      await updateFragmentAsync(database, fragment.id, { lastTouchedAt: nowMs });
    }
    return { status: 'attached', isMainRecording };
  } catch (caughtError) {
    console.warn(`[take] attaching ${fileName} failed:`, caughtError);
    if (audioPath) deleteAudioFile(audioPath);
    return { status: 'failed', reason: 'The file couldn’t be copied. If it’s stored in the cloud, download it first.' };
  }
}

/** Outcome of adding several files at once (stems). */
export interface AttachManyResult {
  attachedCount: number;
  failedFiles: { fileName: string; reason: string }[];
}

/**
 * Lets the user pick the separate tracks of a song (vocals, drums, bass… as
 * exported from a DAW) and attaches them as stems. Each is probed; unplayable
 * files are reported. Labels come from the file names. Returns null if cancelled.
 */
export async function attachStemsAsync(database: SQLiteDatabase, fragment: Fragment): Promise<AttachManyResult | null> {
  const pickedFiles = await pickFilesAsync({ mimeTypes: ['audio/*'], isMultiple: true });
  if (!pickedFiles) return null;

  try {
    const attachResult: AttachManyResult = { attachedCount: 0, failedFiles: [] };
    for (const { file: sourceFile, name: fileName, mimeType } of pickedFiles) {
      const nowMs = Date.now();
      const takeId = createId(nowMs);
      const extension = getAudioFileExtension(fileName, mimeType);
      let audioPath: string | null = null;
      try {
        audioPath = await copyAudioIntoFragmentAsync(sourceFile, fragment.id, extension, getTakeAudioFileName(takeId, extension));
        const probeResult = await probeAudioFileAsync(getAudioFileUri(audioPath));
        if (!probeResult.isPlayable) {
          deleteAudioFile(audioPath);
          attachResult.failedFiles.push({ fileName, reason: 'this phone can’t play this format' });
          continue;
        }
        await insertTakeAsync(database, {
          id: takeId,
          fragmentId: fragment.id,
          audioPath,
          durationMs: probeResult.durationMs,
          createdAt: nowMs,
          label: getLabelFromFileName(fileName),
          kind: 'stem',
        });
        attachResult.attachedCount += 1;
      } catch (caughtError) {
        console.warn(`[stems] attaching ${fileName} failed:`, caughtError);
        if (audioPath) deleteAudioFile(audioPath);
        attachResult.failedFiles.push({ fileName, reason: 'couldn’t be copied' });
      }
    }
    if (attachResult.attachedCount > 0) await updateFragmentAsync(database, fragment.id, { lastTouchedAt: Date.now() });
    return attachResult;
  } finally {
    releasePickedFiles(pickedFiles);
  }
}

/**
 * Lets the user pick one or more videos and attaches them to an idea.
 * Videos aren't probed (some have no audio track); the player reports
 * anything it can't open. Returns null if cancelled.
 */
export async function attachVideosAsync(database: SQLiteDatabase, fragment: Fragment): Promise<AttachManyResult | null> {
  const pickedFiles = await pickFilesAsync({ mimeTypes: ['video/*'], isMultiple: true });
  if (!pickedFiles) return null;

  try {
    const attachResult: AttachManyResult = { attachedCount: 0, failedFiles: [] };
    for (const { file: sourceFile, name: fileName, mimeType } of pickedFiles) {
      const nowMs = Date.now();
      const takeId = createId(nowMs);
      const extension = getVideoFileExtension(fileName, mimeType);
      let videoPath: string | null = null;
      try {
        videoPath = await copyAudioIntoFragmentAsync(sourceFile, fragment.id, extension, getTakeAudioFileName(takeId, extension));
        await insertTakeAsync(database, {
          id: takeId,
          fragmentId: fragment.id,
          audioPath: videoPath,
          durationMs: null,
          createdAt: nowMs,
          label: getLabelFromFileName(fileName),
          kind: 'video',
        });
        attachResult.attachedCount += 1;
      } catch (caughtError) {
        console.warn(`[video] attaching ${fileName} failed:`, caughtError);
        if (videoPath) deleteAudioFile(videoPath);
        attachResult.failedFiles.push({ fileName, reason: 'couldn’t be copied' });
      }
    }
    if (attachResult.attachedCount > 0) await updateFragmentAsync(database, fragment.id, { lastTouchedAt: Date.now() });
    return attachResult;
  } finally {
    releasePickedFiles(pickedFiles);
  }
}

/** Deletes a take and its file. */
export async function removeTakeAsync(database: SQLiteDatabase, take: Take): Promise<void> {
  await deleteTakeAsync(database, take.id);
  deleteAudioFile(take.audioPath);
}
