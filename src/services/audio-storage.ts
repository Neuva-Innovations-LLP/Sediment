/**
 * services/audio-storage.ts
 *
 * Where audio files live and how they move. Each fragment gets its own folder:
 *
 *   <document directory>/fragments/<fragmentId>/original.m4a
 *
 * The database stores the path RELATIVE to the document directory
 * ("fragments/<id>/original.m4a"), because iOS changes the absolute
 * container path between app updates. Use getAudioFileUri() to resolve it.
 */

import { Directory, File, Paths } from 'expo-file-system';

import { ORIGINAL_AUDIO_FILE_NAME } from '@/core/constants';

/** Name of the top-level folder that holds every fragment's files. */
export const FRAGMENTS_FOLDER_NAME = 'fragments';

/** Relative path (from the document directory) of a fragment's main audio file. */
export function getRelativeAudioPath(fragmentId: string): string {
  return `${FRAGMENTS_FOLDER_NAME}/${fragmentId}/${ORIGINAL_AUDIO_FILE_NAME}`;
}

/** The folder for one fragment (not created until needed). */
function getFragmentDirectory(fragmentId: string): Directory {
  return new Directory(Paths.document, FRAGMENTS_FOLDER_NAME, fragmentId);
}

/** Resolves a stored relative audio path into a playable file URI. */
export function getAudioFileUri(relativeAudioPath: string): string {
  return new File(Paths.document, relativeAudioPath).uri;
}

/**
 * Moves a finished recording (from the recorder's temporary location) into the
 * fragment's folder. Returns the relative path to store in the database.
 */
export async function saveRecordingAsync(temporaryRecordingUri: string, fragmentId: string): Promise<string> {
  const fragmentDirectory = getFragmentDirectory(fragmentId);
  fragmentDirectory.create({ intermediates: true, idempotent: true });

  const destinationFile = new File(fragmentDirectory, ORIGINAL_AUDIO_FILE_NAME);
  await new File(temporaryRecordingUri).move(destinationFile);
  return getRelativeAudioPath(fragmentId);
}

/**
 * Copies an existing audio file (import, or restore) into a fragment's folder.
 * The source file is left untouched. Returns the relative path.
 */
export async function copyAudioIntoFragmentAsync(sourceFile: File, fragmentId: string): Promise<string> {
  const fragmentDirectory = getFragmentDirectory(fragmentId);
  fragmentDirectory.create({ intermediates: true, idempotent: true });

  const destinationFile = new File(fragmentDirectory, ORIGINAL_AUDIO_FILE_NAME);
  if (destinationFile.exists) destinationFile.delete();
  await sourceFile.copy(destinationFile);
  return getRelativeAudioPath(fragmentId);
}

/** Writes raw audio bytes (from a backup ZIP) into a fragment's folder. Returns the relative path. */
export function writeAudioBytes(audioBytes: Uint8Array, fragmentId: string): string {
  const fragmentDirectory = getFragmentDirectory(fragmentId);
  fragmentDirectory.create({ intermediates: true, idempotent: true });

  const destinationFile = new File(fragmentDirectory, ORIGINAL_AUDIO_FILE_NAME);
  destinationFile.create({ overwrite: true });
  destinationFile.write(audioBytes);
  return getRelativeAudioPath(fragmentId);
}

/** Reads a fragment's audio bytes (for backup export), or null if the file is missing. */
export async function readAudioBytesAsync(relativeAudioPath: string): Promise<Uint8Array | null> {
  const audioFile = new File(Paths.document, relativeAudioPath);
  if (!audioFile.exists) return null;
  return audioFile.bytes();
}

/** Deletes a fragment's whole folder. Missing folders are ignored. */
export function deleteFragmentFiles(fragmentId: string): void {
  const fragmentDirectory = getFragmentDirectory(fragmentId);
  if (fragmentDirectory.exists) fragmentDirectory.delete();
}

/** Deletes a temporary recording the user discarded. */
export function discardTemporaryRecording(temporaryRecordingUri: string): void {
  const temporaryFile = new File(temporaryRecordingUri);
  if (temporaryFile.exists) temporaryFile.delete();
}
