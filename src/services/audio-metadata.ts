/**
 * services/audio-metadata.ts
 *
 * Reads the tags of a stored recording (artist, album, key, tempo, cover…)
 * with engines/audio-tags.ts, reading only the bytes the tag needs through a
 * FileHandle. Embedded artwork is written once to the cache folder so screens
 * can show it with <Image>.
 *
 * Nothing is stored in the database: tags are read again when needed and kept
 * in memory for the session. When Sediment rewrites a file's tags
 * (services/file-tags-service.ts) the cached result is dropped and screens
 * showing it are told to read it again.
 */

import { Directory, File, FileMode, Paths } from 'expo-file-system';

import { hashString } from '@/core/cover-art';
import { readAudioTagsAsync, type AudioTags, type ByteReader } from '@/engines/audio-tags';

import { getAudioFileUri } from './audio-storage';

/** Tags without the raw artwork bytes, plus where the artwork was cached. */
export type AudioMetadata = Omit<AudioTags, 'artwork'> & {
  /** file:// URI of the embedded cover in the cache folder, or null if the file has none. */
  artworkUri: string | null;
  fileSizeBytes: number;
};

/** Cache sub-folder for extracted covers. The OS may clear it; covers are re-extracted when that happens. */
const ARTWORK_CACHE_FOLDER_NAME = 'artwork';

/** Results by relative audio path, shared by every screen. */
const metadataByAudioPath = new Map<string, Promise<AudioMetadata | null>>();

/** Wraps a native file handle as a ByteReader. */
function createFileReader(handle: { offset: number | null; readBytes(length: number): Promise<Uint8Array> }, size: number): ByteReader {
  return {
    size,
    readAsync: async (offset, length) => {
      if (offset >= size || length <= 0) return new Uint8Array(0);
      handle.offset = offset;
      return handle.readBytes(Math.min(length, size - offset));
    },
  };
}

/** Writes artwork to the cache (once) and returns its URI. */
async function cacheArtworkAsync(audioPath: string, artwork: NonNullable<AudioTags['artwork']>): Promise<string> {
  const directory = new Directory(Paths.cache, ARTWORK_CACHE_FOLDER_NAME);
  directory.create({ intermediates: true, idempotent: true });
  const extension = artwork.mimeType === 'image/png' ? 'png' : 'jpg';
  const artworkFile = new File(directory, `${hashString(audioPath).toString(16)}-${artwork.bytes.length}.${extension}`);
  if (!artworkFile.exists) {
    artworkFile.create({ overwrite: true });
    await artworkFile.write(artwork.bytes);
  }
  return artworkFile.uri;
}

/** Reads a file's tags. Null if the file is missing or can't be opened. */
async function loadAudioMetadataAsync(audioPath: string): Promise<AudioMetadata | null> {
  const audioFile = new File(getAudioFileUri(audioPath));
  if (!audioFile.exists) return null;
  const handle = audioFile.open(FileMode.ReadOnly);
  try {
    const size = handle.size ?? audioFile.size;
    const { artwork, ...tags } = await readAudioTagsAsync(createFileReader(handle, size));
    const artworkUri = artwork ? await cacheArtworkAsync(audioPath, artwork) : null;
    return { ...tags, artworkUri, fileSizeBytes: size };
  } finally {
    handle.close();
  }
}

/**
 * Tags for a stored recording (relative audio path), read once per session.
 * Resolves to null for a missing or unreadable file; never rejects.
 */
export function getAudioMetadataAsync(audioPath: string): Promise<AudioMetadata | null> {
  const cached = metadataByAudioPath.get(audioPath);
  if (cached) return cached;
  const loading = loadAudioMetadataAsync(audioPath).catch((caughtError: unknown) => {
    console.warn(`[metadata] reading tags of ${audioPath} failed:`, caughtError);
    return null;
  });
  metadataByAudioPath.set(audioPath, loading);
  return loading;
}

/** Called with the path whose tags changed. */
type MetadataListener = (audioPath: string) => void;
const metadataListeners = new Set<MetadataListener>();

/** Calls `listener` when a file's tags are forgotten. Returns the unsubscribe function. */
export function subscribeToMetadataChanges(listener: MetadataListener): () => void {
  metadataListeners.add(listener);
  return () => metadataListeners.delete(listener);
}

/** Forgets a path's tags (call when its file is replaced or deleted); screens showing them read them again. */
export function forgetAudioMetadata(audioPath: string): void {
  metadataByAudioPath.delete(audioPath);
  for (const listener of [...metadataListeners]) listener(audioPath);
}
