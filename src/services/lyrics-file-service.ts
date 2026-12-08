/**
 * services/lyrics-file-service.ts
 *
 * Reads lyrics from a file the user picks: plain text (.txt, .md), synced
 * lyrics (.lrc) or subtitles (.srt, .vtt). The file is only read, never kept:
 * its words become the song's lyrics (engines/lyric-tools.ts parseLyricsFile
 * removes timestamps and tags).
 */

import { File } from 'expo-file-system';

import { parseLyricsFile } from '@/engines/lyric-tools';

/** Files bigger than this aren't lyrics (or aren't text). */
const LYRICS_FILE_MAX_BYTES = 512 * 1024;

/** What picking a lyrics file gave. */
export type LyricsFileResult = { status: 'cancelled' } | { status: 'read'; lyrics: string } | { status: 'failed'; reason: string };

/** Asks for a lyrics file and returns its words. Never throws. */
export async function pickLyricsFileAsync(): Promise<LyricsFileResult> {
  try {
    // .lrc and .srt files often have no text type on Android, so any file is offered.
    const pickResult = await File.pickFileAsync({ mimeTypes: ['text/*', 'application/octet-stream', 'application/x-subrip', '*/*'] });
    if (pickResult.canceled) return { status: 'cancelled' };
    const lyricsFile = pickResult.result;
    if (lyricsFile.size > LYRICS_FILE_MAX_BYTES) return { status: 'failed', reason: 'That file is too big to be lyrics.' };
    const fileText = await lyricsFile.text();
    // Text files don't contain NUL characters; audio, images and documents do.
    if (fileText.includes('\u0000')) return { status: 'failed', reason: 'That isn’t a text file. Pick a .txt, .lrc or .srt file.' };
    const lyrics = parseLyricsFile(fileText);
    if (!lyrics) return { status: 'failed', reason: 'That file has no lyrics in it.' };
    return { status: 'read', lyrics };
  } catch (caughtError) {
    console.warn('[lyrics-file] reading failed:', caughtError);
    return { status: 'failed', reason: 'That file couldn’t be read. Try again.' };
  }
}
