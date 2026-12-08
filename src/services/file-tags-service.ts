/**
 * services/file-tags-service.ts
 *
 * Writes a song's details (title, artist, album, comment, lyrics, key,
 * tempo…) into its recording file, so the file says the same as Sediment
 * when it is shared, exported or opened in another app.
 *
 * Steps, each of which leaves the original untouched if it fails:
 *   read the file → rewrite its tags (engines/audio-tag-writer.ts) → read the
 *   new bytes back and check them → replace the file through a temporary copy.
 * Writes to one file run one after another, never interleaved.
 *
 * Only the main recording of an idea is written; takes, stems and videos are
 * left as they are.
 */

import type { Fragment } from '@/core/types';
import { canWriteTags, doTagsMatch, TagWriteError, writeAudioTags, type TagField, type TagValues } from '@/engines/audio-tag-writer';
import { createMemoryReader, detectContainer, readAudioTagsAsync } from '@/engines/audio-tags';

import { forgetAudioMetadata } from './audio-metadata';
import { readAudioBytesAsync, replaceAudioFileBytesAsync } from './audio-storage';

/** Files larger than this are not rewritten (the whole file is held in memory). */
export const MAX_TAG_WRITE_FILE_BYTES = 300 * 1024 * 1024;

/** What happened to the file. */
export type FileTagResult =
  | { status: 'written' }
  /** The format can't hold tags we write (Ogg, unknown) or is too large: details stay in Sediment only. */
  | { status: 'unsupported'; message: string }
  | { status: 'failed'; message: string };

/** The song details of an idea as tag values, for the given fields (all by default). */
export function getFragmentTagValues(fragment: Fragment, fields?: readonly TagField[]): TagValues {
  const all: Required<TagValues> = {
    title: fragment.title,
    artist: fragment.artist,
    albumArtist: fragment.albumArtist,
    album: fragment.album,
    year: fragment.releaseYear,
    genre: fragment.genre,
    composer: fragment.composer,
    comment: fragment.comment,
    lyrics: fragment.body,
    tempoBpm: fragment.tempoBpm,
    musicalKey: fragment.musicalKey,
  };
  if (!fields) return all;
  return Object.fromEntries(fields.map((field) => [field, all[field]])) as TagValues;
}

/** The last write queued for each file, so the next waits for it. */
const writesByPath = new Map<string, Promise<FileTagResult>>();

/** Rewrites one file's tags. Never rejects. */
async function writeNowAsync(audioPath: string, values: TagValues): Promise<FileTagResult> {
  try {
    const fileBytes = await readAudioBytesAsync(audioPath);
    if (!fileBytes) return { status: 'failed', message: 'The recording file is missing.' };
    if (fileBytes.length > MAX_TAG_WRITE_FILE_BYTES) return { status: 'unsupported', message: 'This file is too large to change here.' };
    const container = detectContainer(fileBytes.subarray(0, 12));
    if (!canWriteTags(container)) {
      return { status: 'unsupported', message: container === 'ogg' ? 'Ogg files can’t be changed yet.' : 'This kind of file can’t be changed.' };
    }

    const newBytes = writeAudioTags(fileBytes, values);
    const readBack = await readAudioTagsAsync(createMemoryReader(newBytes));
    if (readBack.container !== container || !doTagsMatch(readBack, values)) {
      console.warn(`[file-tags] read-back check failed for ${audioPath}; the file was left as it was`);
      return { status: 'failed', message: 'The file couldn’t be updated safely, so it was left as it was.' };
    }

    await replaceAudioFileBytesAsync(audioPath, newBytes);
    forgetAudioMetadata(audioPath);
    return { status: 'written' };
  } catch (caughtError) {
    if (caughtError instanceof TagWriteError) return { status: 'unsupported', message: caughtError.message };
    console.warn(`[file-tags] writing ${audioPath} failed:`, caughtError);
    return { status: 'failed', message: 'The file couldn’t be updated. Your details are saved in Sediment.' };
  }
}

/**
 * Writes `values` into the recording at `audioPath` (relative). Fields left
 * out of `values` keep what the file says; null removes a field.
 */
export function writeFileTagsAsync(audioPath: string, values: TagValues): Promise<FileTagResult> {
  const previous = writesByPath.get(audioPath) ?? Promise.resolve<FileTagResult>({ status: 'written' });
  const next = previous.then(() => writeNowAsync(audioPath, values));
  writesByPath.set(audioPath, next);
  void next.finally(() => {
    if (writesByPath.get(audioPath) === next) writesByPath.delete(audioPath);
  });
  return next;
}

/** Writes an idea's details (the given fields, or all) into its main recording. Ideas without one are skipped. */
export async function writeFragmentTagsAsync(fragment: Fragment, fields?: readonly TagField[]): Promise<FileTagResult | null> {
  if (!fragment.audioPath) return null;
  return writeFileTagsAsync(fragment.audioPath, getFragmentTagValues(fragment, fields));
}
