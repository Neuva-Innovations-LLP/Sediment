/**
 * services/lyrics-file-service.ts
 *
 * Reads lyrics from a file the user picks: plain text (.txt, .md), synced
 * lyrics (.lrc) or subtitles (.srt, .vtt). The file is only read, never kept:
 * its words become the song's lyrics (engines/lyric-tools.ts parseLyricsFile
 * removes timestamps and tags). When the file has line times, they are kept
 * too, as synced lyrics (engines/lyric-sync.ts), so Now Playing can follow
 * the song straight away.
 */

import { File } from 'expo-file-system';

import { formatSyncedLyrics, getTimedLinesFromFile } from '@/engines/lyric-sync';
import { parseLyricsFile } from '@/engines/lyric-tools';

/** Files bigger than this aren't lyrics (or aren't text). */
const LYRICS_FILE_MAX_BYTES = 512 * 1024;

/** What picking a lyrics file gave. */
export type LyricsFileResult =
  | { status: 'cancelled' }
  /** `syncedLyrics`: LRC text when the file had line times, else null. */
  | { status: 'read'; lyrics: string; syncedLyrics: string | null }
  | { status: 'failed'; reason: string };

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
    const timedLines = getTimedLinesFromFile(fileText).filter((line) => line.text !== '');
    return { status: 'read', lyrics, syncedLyrics: timedLines.length > 0 ? formatSyncedLyrics(timedLines) : null };
  } catch (caughtError) {
    console.warn('[lyrics-file] reading failed:', caughtError);
    return { status: 'failed', reason: 'That file couldn’t be read. Try again.' };
  }
}
