/**
 * services/share-service.ts
 *
 * Sends one idea out through the phone's share sheet: to a bandmate, a DAW,
 * or the user's own notes app. Sediment never uploads anything itself; the
 * app the user picks decides what happens next.
 *
 * - An idea with a recording shares the audio file (its title is the dialog title).
 * - A text-only idea shares its title and text.
 */

import * as Sharing from 'expo-sharing';
import { Share } from 'react-native';

import { getAudioMimeType, getFileNameFromPath } from '@/core/audio-files';
import { formatMusicalDetails } from '@/core/musical-details';
import type { Fragment } from '@/core/types';

import { doesAudioFileExist, getAudioFileUri } from './audio-storage';

/** Why an idea could not be shared. */
export class ShareError extends Error {}

/**
 * Opens the share sheet for an idea.
 * @throws ShareError when the recording file is missing or sharing isn't available.
 */
export async function shareFragmentAsync(fragment: Fragment): Promise<void> {
  if (fragment.audioPath) {
    if (!doesAudioFileExist(fragment.audioPath)) throw new ShareError('The recording file is missing.');
    if (!(await Sharing.isAvailableAsync())) throw new ShareError('Sharing isn’t available on this phone.');
    await Sharing.shareAsync(getAudioFileUri(fragment.audioPath), {
      mimeType: getAudioMimeType(getFileNameFromPath(fragment.audioPath)),
      dialogTitle: fragment.title ?? 'Idea',
    });
    return;
  }
  await Share.share({ message: createShareText(fragment) });
}

/** Plain text for a text-only idea: title, optional key/tempo line, then the text. */
export function createShareText(fragment: Pick<Fragment, 'title' | 'body' | 'musicalKey' | 'tempoBpm'>): string {
  const lines: string[] = [];
  if (fragment.title) lines.push(fragment.title);
  const detailsLine = formatMusicalDetails(fragment.musicalKey, fragment.tempoBpm);
  if (detailsLine) lines.push(detailsLine);
  if (fragment.body) lines.push('', fragment.body);
  return lines.join('\n').trim();
}
