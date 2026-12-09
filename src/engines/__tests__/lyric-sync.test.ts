/**
 * engines/__tests__/lyric-sync.test.ts
 *
 * Timed lyrics: LRC and subtitle parsing, formatting, the active line, and
 * the sync screen's tap rules.
 */

import {
  buildTimedLines,
  formatLrcTime,
  formatSyncedLyrics,
  getActiveLineIndex,
  getNextUntimedIndex,
  getSyncableLines,
  getTimedLinesFromFile,
  matchSavedTimes,
  parseSubtitleTimings,
  parseSyncedLyrics,
  setLineTime,
} from '@/engines/lyric-sync';

describe('parseSyncedLyrics', () => {
  it('reads LRC lines, sorted, ignoring headers and untimed lines', () => {
    const lrc = '[ti:Harbour]\n[00:12.50]Second line\n[00:02.00]First line\nno time here\n[01:05.123]<01:05.20>Third';
    expect(parseSyncedLyrics(lrc)).toEqual([
      { timeMs: 2000, text: 'First line' },
      { timeMs: 12500, text: 'Second line' },
      { timeMs: 65123, text: 'Third' },
    ]);
  });

  it('repeats a line with several times and applies the offset', () => {
    const lrc = '[offset:+500]\n[00:10.00][00:40.00]Chorus';
    expect(parseSyncedLyrics(lrc)).toEqual([
      { timeMs: 9500, text: 'Chorus' },
      { timeMs: 39500, text: 'Chorus' },
    ]);
  });

  it('gives nothing for empty or plain text', () => {
    expect(parseSyncedLyrics(null)).toEqual([]);
    expect(parseSyncedLyrics('just words\nmore words')).toEqual([]);
  });
});

describe('subtitles', () => {
  it('reads SRT cues', () => {
    const srt = '1\n00:00:01,500 --> 00:00:03,000\nHello\nthere\n\n2\n00:01:02,000 --> 00:01:04,000\n<i>Again</i>\n';
    expect(parseSubtitleTimings(srt)).toEqual([
      { timeMs: 1500, text: 'Hello there' },
      { timeMs: 62000, text: 'Again' },
    ]);
  });

  it('picks the right parser for a file', () => {
    expect(getTimedLinesFromFile('WEBVTT\n\n00:05.000 --> 00:06.000\nHi')).toEqual([{ timeMs: 5000, text: 'Hi' }]);
    expect(getTimedLinesFromFile('[00:01.00]Hi')).toEqual([{ timeMs: 1000, text: 'Hi' }]);
    expect(getTimedLinesFromFile('Hi')).toEqual([]);
  });
});

describe('formatting', () => {
  it('formats LRC times', () => {
    expect(formatLrcTime(83450)).toBe('[01:23.45]');
    expect(formatLrcTime(0)).toBe('[00:00.00]');
  });

  it('round-trips', () => {
    const lines = [
      { timeMs: 3000, text: 'B' },
      { timeMs: 1000, text: 'A' },
    ];
    expect(parseSyncedLyrics(formatSyncedLyrics(lines))).toEqual([
      { timeMs: 1000, text: 'A' },
      { timeMs: 3000, text: 'B' },
    ]);
  });
});

describe('getActiveLineIndex', () => {
  const lines = [
    { timeMs: 1000, text: 'A' },
    { timeMs: 5000, text: 'B' },
    { timeMs: 9000, text: 'C' },
  ];

  it('finds the line being sung', () => {
    expect(getActiveLineIndex(lines, 0)).toBe(-1);
    expect(getActiveLineIndex(lines, 1000)).toBe(0);
    expect(getActiveLineIndex(lines, 7000)).toBe(1);
    expect(getActiveLineIndex(lines, 99999)).toBe(2);
    expect(getActiveLineIndex([], 5)).toBe(-1);
  });
});

describe('the sync screen', () => {
  it('lists the non-blank lines', () => {
    expect(getSyncableLines('  One \n\nTwo\n')).toEqual(['One', 'Two']);
    expect(getSyncableLines(null)).toEqual([]);
  });

  it('keeps saved times for unchanged lines', () => {
    const saved = [
      { timeMs: 1000, text: 'One' },
      { timeMs: 2000, text: 'Two' },
    ];
    expect(matchSavedTimes(['One', 'Changed', 'Two'], saved)).toEqual([1000, null, 2000]);
  });

  it('records taps and clears later times that would run backwards', () => {
    const times = [1000, 2000, 3000];
    expect(setLineTime(times, 1, 2500)).toEqual([1000, 2500, 3000]);
    expect(setLineTime(times, 0, 2500)).toEqual([2500, null, 3000]);
  });

  it('builds timed lines and finds the next line to tap', () => {
    expect(buildTimedLines(['A', 'B', 'C'], [1000, null, 500])).toEqual([
      { timeMs: 500, text: 'C' },
      { timeMs: 1000, text: 'A' },
    ]);
    expect(getNextUntimedIndex([1000, null, 500])).toBe(1);
    expect(getNextUntimedIndex([1000, 2000])).toBe(2);
  });
});
