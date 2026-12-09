/**
 * services/file-picker.ts
 *
 * Picks files from the phone and gives each one with its real name.
 *
 * Why not File.pickFileAsync (expo-file-system): on Android its `name` is the
 * end of the picked URI, which for many providers (Downloads, Recent, Drive)
 * is an encoded document id such as "msf:1000454829", not "Demo vocals.mp3".
 * Imported songs were titled "msf:1000454829" and stems listed that way.
 * expo-document-picker asks the provider for the display name instead
 * (OpenableColumns.DISPLAY_NAME on Android), so it is used for every pick.
 *
 * The picked file is copied to the app's cache first (the picker's default),
 * which works for every provider on both platforms; call releasePickedFiles
 * when done so the copies don't pile up.
 */

import * as DocumentPicker from 'expo-document-picker';
import { File } from 'expo-file-system';

import { choosePickedFileName } from '@/core/audio-files';

/** One picked file. */
export interface PickedFile {
  /** The cached copy, readable with expo-file-system. */
  file: File;
  /** The name shown in the phone's file manager ("Demo vocals.mp3"). */
  name: string;
  /** MIME type the provider reported, if any. */
  mimeType: string | null;
  /** Last-modified time in epoch ms reported by the provider, if any. */
  lastModifiedAt: number | null;
  /** Size in bytes, if known. */
  sizeBytes: number | null;
}

/**
 * Opens the system picker. Returns null when the user cancels.
 * `mimeTypes` may use wildcards ("audio/*").
 */
export async function pickFilesAsync(options: { mimeTypes: string[]; isMultiple?: boolean }): Promise<PickedFile[] | null> {
  const pickResult = await DocumentPicker.getDocumentAsync({
    type: options.mimeTypes,
    multiple: options.isMultiple ?? false,
    copyToCacheDirectory: true,
  });
  if (pickResult.canceled || pickResult.assets.length === 0) return null;
  return pickResult.assets.map((asset) => {
    const file = new File(asset.uri);
    return {
      file,
      name: choosePickedFileName(asset.name, file.name),
      mimeType: asset.mimeType ?? null,
      // The picker reports "now" when it doesn't know; the import code treats future/odd dates safely.
      lastModifiedAt: typeof asset.lastModified === 'number' && asset.lastModified > 0 ? asset.lastModified : null,
      sizeBytes: typeof asset.size === 'number' ? asset.size : null,
    };
  });
}

/** Deletes the cached copies made by pickFilesAsync. Never throws. */
export function releasePickedFiles(pickedFiles: readonly PickedFile[]): void {
  for (const pickedFile of pickedFiles) {
    try {
      if (pickedFile.file.exists) pickedFile.file.delete();
    } catch {
      // The cache is cleared by the system anyway.
    }
  }
}
