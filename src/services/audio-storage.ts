/**
 * services/audio-storage.ts
 *
 * Where audio files live and how they move. Each fragment gets its own folder:
 *
 *   <document directory>/fragments/<fragmentId>/original.<ext>
 *
 * In-app recordings are always original.m4a. Imported files keep their real
 * extension (see core/audio-files.ts for why). Extra recordings attached later
 * ("takes") sit next to it as take-<takeId>.<ext>.
 *
 * The database stores the path RELATIVE to the document directory
 * ("fragments/<id>/original.m4a"), because iOS changes the absolute
 * container path between app updates. Use getAudioFileUri() to resolve it.
 */

import { Directory, File, Paths } from 'expo-file-system';

import { getOriginalAudioFileName } from '@/core/audio-files';

/** Name of the top-level folder that holds every fragment's files. */
export const FRAGMENTS_FOLDER_NAME = 'fragments';

/** Thrown when a copied or written audio file turns out empty or missing. */
export class AudioFileError extends Error {}

/** Relative path (from the document directory) of a fragment's main audio file. */
export function getRelativeAudioPath(fragmentId: string, audioFileName: string = getOriginalAudioFileName()): string {
  return `${FRAGMENTS_FOLDER_NAME}/${fragmentId}/${audioFileName}`;
}

/** The folder for one fragment (not created until needed). */
function getFragmentDirectory(fragmentId: string): Directory {
  return new Directory(Paths.document, FRAGMENTS_FOLDER_NAME, fragmentId);
}

/** The File object for a stored relative audio path. */
function getStoredAudioFile(relativeAudioPath: string): File {
  return new File(Paths.document, relativeAudioPath);
}

/** Resolves a stored relative audio path into a playable file URI. */
export function getAudioFileUri(relativeAudioPath: string): string {
  return getStoredAudioFile(relativeAudioPath).uri;
}

/** True if the audio file for a stored relative path exists and isn't empty. */
export function doesAudioFileExist(relativeAudioPath: string): boolean {
  const audioFile = getStoredAudioFile(relativeAudioPath);
  return audioFile.exists && audioFile.size > 0;
}

/**
 * Moves a finished recording (from the recorder's temporary location) into the
 * fragment's folder. Returns the relative path to store in the database.
 */
export async function saveRecordingAsync(
  temporaryRecordingUri: string,
  fragmentId: string,
  audioFileName: string = getOriginalAudioFileName()
): Promise<string> {
  const fragmentDirectory = getFragmentDirectory(fragmentId);
  fragmentDirectory.create({ intermediates: true, idempotent: true });

  const destinationFile = new File(fragmentDirectory, audioFileName);
  await new File(temporaryRecordingUri).move(destinationFile);
  assertNonEmpty(destinationFile);
  return getRelativeAudioPath(fragmentId, audioFileName);
}

/**
 * Copies an existing audio file (import) into a fragment's folder, keeping the
 * given extension. The source file is left untouched. Returns the relative path.
 * @throws AudioFileError if the copy is missing or empty (e.g. an unreadable cloud file).
 */
export async function copyAudioIntoFragmentAsync(
  sourceFile: File,
  fragmentId: string,
  extension: string,
  audioFileName: string = getOriginalAudioFileName(extension)
): Promise<string> {
  const fragmentDirectory = getFragmentDirectory(fragmentId);
  fragmentDirectory.create({ intermediates: true, idempotent: true });

  const destinationFile = new File(fragmentDirectory, audioFileName);
  if (destinationFile.exists) destinationFile.delete();
  await sourceFile.copy(destinationFile);
  assertNonEmpty(destinationFile);
  return getRelativeAudioPath(fragmentId, audioFileName);
}

/**
 * Writes raw audio bytes (from a backup ZIP) into a fragment's folder under
 * `audioFileName` ("original.<ext>" or "take-<id>.<ext>"). Returns the relative path.
 */
export async function writeAudioBytesAsync(audioBytes: Uint8Array, fragmentId: string, audioFileName: string): Promise<string> {
  const fragmentDirectory = getFragmentDirectory(fragmentId);
  fragmentDirectory.create({ intermediates: true, idempotent: true });

  const destinationFile = new File(fragmentDirectory, audioFileName);
  destinationFile.create({ overwrite: true });
  // write() is asynchronous: wait for it, so the file is complete before it is used.
  await destinationFile.write(audioBytes);
  assertNonEmpty(destinationFile);
  return getRelativeAudioPath(fragmentId, audioFileName);
}

/**
 * Replaces a stored file's bytes (after its tags were rewritten). The new
 * bytes go to a temporary file beside it first and only then take its place,
 * so a failure part-way leaves the original as it was.
 */
export async function replaceAudioFileBytesAsync(relativeAudioPath: string, audioBytes: Uint8Array): Promise<void> {
  const originalFile = getStoredAudioFile(relativeAudioPath);
  if (!originalFile.exists) throw new AudioFileError(`Audio file is missing: ${relativeAudioPath}`);
  const temporaryFile = new File(`${originalFile.uri}.saving`);
  temporaryFile.create({ overwrite: true });
  try {
    await temporaryFile.write(audioBytes);
    if (temporaryFile.size !== audioBytes.length) throw new AudioFileError('The new file was not written completely.');
    await temporaryFile.move(originalFile, { overwrite: true });
  } catch (caughtError) {
    if (temporaryFile.exists) temporaryFile.delete();
    throw caughtError;
  }
}

/** Size and last-changed time of a stored file, or null if it is missing. */
export function getStoredFileStamp(relativeAudioPath: string): { sizeBytes: number; modifiedAtMs: number | null } | null {
  const audioFile = getStoredAudioFile(relativeAudioPath);
  if (!audioFile.exists) return null;
  return { sizeBytes: audioFile.size, modifiedAtMs: audioFile.modificationTime ?? null };
}

/** Reads a fragment's audio bytes (for backup export), or null if the file is missing. */
export async function readAudioBytesAsync(relativeAudioPath: string): Promise<Uint8Array | null> {
  const audioFile = getStoredAudioFile(relativeAudioPath);
  if (!audioFile.exists) return null;
  return audioFile.bytes();
}

/** Deletes one stored audio file (a take). Missing files are ignored. */
export function deleteAudioFile(relativeAudioPath: string): void {
  const audioFile = getStoredAudioFile(relativeAudioPath);
  if (audioFile.exists) audioFile.delete();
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

/** Throws if a file we just wrote is missing or has no bytes. */
function assertNonEmpty(writtenFile: File): void {
  if (!writtenFile.exists || writtenFile.size === 0) {
    throw new AudioFileError(`Audio file is empty or missing: ${writtenFile.name}`);
  }
}
