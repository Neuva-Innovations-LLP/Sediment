/**
 * engines/lyric-sync.ts
 *
 * Timed (synced) lyrics: each line has the moment it starts in the song, so
 * Now Playing can light up the line being sung and scroll with it.
 *
 * Timings are kept in the LRC format ("[01:23.45]Line"), the common open
 * format for synced lyrics, in `fragments.synced_lyrics`. They come from:
 * - the "Sync lyrics" screen, where the user taps as each line starts, or
 * - a lyrics file that already has times (.lrc, .srt, .vtt).
 * The plain lyrics (`fragments.body`) stay as they are, untimed.
 *
 * Pure, so it's unit-tested.
 */

/** One line with the time it starts. */
export interface TimedLyricLine {
  /** Start of the line from the start of the song, in ms. */
  timeMs: number;
  text: string;
}

/** "[mm:ss]", "[mm:ss.x]", "[mm:ss.xx]", "[mm:ss.xxx]" (also "[mm:ss:xx]" from some editors). */
const LRC_LINE_TIME_TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g;
/** "[offset:+250]": shifts every time (ms; positive = lyrics appear earlier). */
const LRC_OFFSET_TAG = /^\s*\[offset\s*:\s*([+-]?\d+)\s*\]\s*$/i;
/** Word-level time tags inside a line ("<01:23.45>"), dropped. */
const LRC_WORD_TIME_TAG = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g;
/** "00:00:01,000 --> 00:00:04,000" (SRT) or "00:01.000 --> 00:04.000" (VTT). */
const SUBTITLE_TIMING = /^\s*(?:(\d{1,2}):)?(\d{1,2}):(\d{1,2})[,.](\d{1,3})\s*-->/;

/** Milliseconds from LRC fields; the fraction "5" means 500 ms, "05" 50 ms, "005" 5 ms. */
function toMs(minutes: string, seconds: string, fraction: string | undefined): number {
  const fractionMs = fraction ? Math.round(Number(`0.${fraction}`) * 1000) : 0;
  return Number(minutes) * 60_000 + Number(seconds) * 1000 + fractionMs;
}

/**
 * Lines and times from LRC text. A line with several time tags
 * ("[00:10.00][00:40.00]Chorus") is used at each time. Lines without a time
 * tag, and header tags, are ignored. Sorted by time.
 */
export function parseSyncedLyrics(lrcText: string | null | undefined): TimedLyricLine[] {
  if (!lrcText) return [];
  let offsetMs = 0;
  const timedLines: TimedLyricLine[] = [];
  for (const rawLine of lrcText.replace(/^﻿/, '').split(/\r?\n/)) {
    const offsetMatch = LRC_OFFSET_TAG.exec(rawLine);
    if (offsetMatch) {
      offsetMs = Number(offsetMatch[1]);
      continue;
    }
    const times: number[] = [];
    for (const match of rawLine.matchAll(LRC_LINE_TIME_TAG)) times.push(toMs(match[1], match[2], match[3]));
    if (times.length === 0) continue;
    const text = rawLine.replace(LRC_LINE_TIME_TAG, '').replace(LRC_WORD_TIME_TAG, '').trim();
    for (const timeMs of times) timedLines.push({ timeMs, text });
  }
  return timedLines
    .map((line) => ({ ...line, timeMs: Math.max(0, line.timeMs - offsetMs) }))
    .sort((first, second) => first.timeMs - second.timeMs);
}

/** Lines and times from SRT or VTT subtitles: each cue's start and its text (lines joined). */
export function parseSubtitleTimings(subtitleText: string): TimedLyricLine[] {
  const timedLines: TimedLyricLine[] = [];
  let current: { timeMs: number; textLines: string[] } | null = null;
  const finish = () => {
    if (current && current.textLines.length > 0) timedLines.push({ timeMs: current.timeMs, text: current.textLines.join(' ') });
    current = null;
  };
  for (const rawLine of subtitleText.replace(/^﻿/, '').split(/\r?\n/)) {
    const timing = SUBTITLE_TIMING.exec(rawLine);
    if (timing) {
      finish();
      const [, hours, minutes, seconds, fraction] = timing;
      current = { timeMs: Number(hours ?? 0) * 3_600_000 + toMs(minutes, seconds, fraction.padEnd(3, '0')), textLines: [] };
      continue;
    }
    const text = rawLine.replace(/<[^>]+>/g, '').trim();
    if (!text) {
      finish();
      continue;
    }
    if (current) current.textLines.push(text);
  }
  finish();
  return timedLines.sort((first, second) => first.timeMs - second.timeMs);
}

/**
 * Timed lines from a lyrics file's text: LRC line times, or subtitle cues.
 * Empty when the file has no times (plain text).
 */
export function getTimedLinesFromFile(fileText: string): TimedLyricLine[] {
  if (/-->/.test(fileText)) return parseSubtitleTimings(fileText);
  return parseSyncedLyrics(fileText);
}

/** "[01:23.45]" for 83 450 ms. */
export function formatLrcTime(timeMs: number): string {
  const totalCentiseconds = Math.round(Math.max(0, timeMs) / 10);
  const minutes = Math.floor(totalCentiseconds / 6000);
  const seconds = Math.floor((totalCentiseconds % 6000) / 100);
  const centiseconds = totalCentiseconds % 100;
  const twoDigits = (value: number) => value.toString().padStart(2, '0');
  return `[${twoDigits(minutes)}:${twoDigits(seconds)}.${twoDigits(centiseconds)}]`;
}

/** LRC text for timed lines, one per line, in time order. */
export function formatSyncedLyrics(timedLines: readonly TimedLyricLine[]): string {
  return [...timedLines]
    .sort((first, second) => first.timeMs - second.timeMs)
    .map((line) => `${formatLrcTime(line.timeMs)}${line.text}`)
    .join('\n');
}

/**
 * Index of the line being sung at `positionMs`: the last line that has
 * started. -1 before the first line. Binary search (lines are sorted).
 */
export function getActiveLineIndex(timedLines: readonly TimedLyricLine[], positionMs: number): number {
  let low = 0;
  let high = timedLines.length - 1;
  let found = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    if (timedLines[middle].timeMs <= positionMs) {
      found = middle;
      low = middle + 1;
    } else {
      high = middle - 1;
    }
  }
  return found;
}

/** The lines to time: every non-blank line of the plain lyrics, trimmed. */
export function getSyncableLines(lyrics: string | null | undefined): string[] {
  if (!lyrics) return [];
  return lyrics
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line !== '');
}

/**
 * Times already known for `lines` from saved timings, matched in order by
 * text, so re-opening the sync screen keeps earlier work. A line with no
 * match gets null. (Lines edited since syncing lose their time.)
 */
export function matchSavedTimes(lines: readonly string[], savedLines: readonly TimedLyricLine[]): (number | null)[] {
  let searchFrom = 0;
  return lines.map((line) => {
    for (let savedIndex = searchFrom; savedIndex < savedLines.length; savedIndex += 1) {
      if (savedLines[savedIndex].text === line) {
        searchFrom = savedIndex + 1;
        return savedLines[savedIndex].timeMs;
      }
    }
    return null;
  });
}

/**
 * Records a tap: line `lineIndex` starts at `timeMs`. Later lines that were
 * timed earlier than this (the user went back and re-tapped) lose their
 * time, so the times always run forwards.
 */
export function setLineTime(times: readonly (number | null)[], lineIndex: number, timeMs: number): (number | null)[] {
  return times.map((existing, index) => {
    if (index === lineIndex) return Math.max(0, Math.round(timeMs));
    if (index > lineIndex && existing !== null && existing <= timeMs) return null;
    return existing;
  });
}

/** Timed lines from the sync screen's lines and times; lines with no time are left out. */
export function buildTimedLines(lines: readonly string[], times: readonly (number | null)[]): TimedLyricLine[] {
  const timedLines: TimedLyricLine[] = [];
  lines.forEach((text, index) => {
    const timeMs = times[index];
    if (timeMs !== null && timeMs !== undefined) timedLines.push({ timeMs, text });
  });
  return timedLines.sort((first, second) => first.timeMs - second.timeMs);
}

/** The first line without a time, or the line count when all are timed. */
export function getNextUntimedIndex(times: readonly (number | null)[]): number {
  const index = times.findIndex((timeMs) => timeMs === null);
  return index === -1 ? times.length : index;
}
