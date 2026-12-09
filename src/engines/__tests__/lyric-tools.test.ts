/**
 * engines/__tests__/lyric-tools.test.ts
 */

import { analyseLyrics, countLineSyllables, countSyllables, getRhymeKey, LYRICS_FILE_MAX_LENGTH, parseLyricsFile } from '@/engines/lyric-tools';

describe('countSyllables', () => {
  it.each([
    ['cat', 1],
    ['made', 1],
    ['named', 1],
    ['wanted', 2],
    ['table', 2],
    ['music', 2],
    ['melody', 3],
    ['piano', 3],
    ['radio', 3],
    ['yesterday', 3],
    ['beautiful', 3],
    ['fire', 1],
    ["don't", 1],
    ['Hello!', 2],
  ])('%s has %i', (word, syllables) => {
    expect(countSyllables(word)).toBe(syllables);
  });

  it('counts a whole line', () => {
    expect(countLineSyllables('Here comes the sun')).toBe(4);
    expect(countLineSyllables('Twinkle twinkle little star')).toBe(7);
  });
});

describe('getRhymeKey', () => {
  it('matches words that rhyme despite spelling', () => {
    expect(getRhymeKey('night')).toBe(getRhymeKey('bite'));
    expect(getRhymeKey('day')).toBe(getRhymeKey('away'));
    expect(getRhymeKey('sky')).toBe(getRhymeKey('high'));
    expect(getRhymeKey('free')).toBe(getRhymeKey('sea'));
    expect(getRhymeKey('heart')).toBe(getRhymeKey('apart'));
  });

  it('keeps words that do not rhyme apart', () => {
    expect(getRhymeKey('night')).not.toBe(getRhymeKey('day'));
    expect(getRhymeKey('love')).not.toBe(getRhymeKey('heart'));
  });
});

describe('analyseLyrics', () => {
  it('finds an ABAB scheme and counts syllables per line', () => {
    const lines = analyseLyrics(['I walked out in the night', 'and lost my way', 'the stars were burning bright', 'I could not stay'].join('\n'));
    expect(lines.map((line) => line.rhymeLetter)).toEqual(['A', 'B', 'A', 'B']);
    expect(lines[0].syllables).toBe(6);
  });

  it('leaves blank lines and lone endings without a letter', () => {
    const lines = analyseLyrics('Hello there\n\nnothing rhymes');
    expect(lines.map((line) => line.rhymeLetter)).toEqual([null, null, null]);
    expect(lines[1].syllables).toBe(0);
  });
});

describe('parseLyricsFile', () => {
  it('keeps plain text, trimming and folding blank lines', () => {
    expect(parseLyricsFile('\uFEFF  First line  \r\nSecond line\r\n\r\n\r\n\r\nChorus\n\n')).toBe('First line\nSecond line\n\nChorus');
  });

  it('strips LRC headers and time tags, word tags included', () => {
    const lrc = '[ar:Someone]\n[ti:Harbour]\n[length: 03:12]\n[00:12.30]Lights on the water\n[00:15.00][01:40.00]<00:15.00>Hold <00:15.50>on\n\n[00:20]';
    expect(parseLyricsFile(lrc)).toBe('Lights on the water\nHold on');
  });

  it('strips subtitle numbers, timings and cue gaps', () => {
    const srt = '1\n00:00:01,000 --> 00:00:04,000\nLights on the water\n\n2\n00:00:04,500 --> 00:00:07,000\nHold on\n';
    expect(parseLyricsFile(srt)).toBe('Lights on the water\nHold on');
    expect(parseLyricsFile('WEBVTT\n\n00:01.000 --> 00:04.000\nOne line')).toBe('One line');
  });

  it('keeps bracketed words that are not tags, and caps the length', () => {
    expect(parseLyricsFile('[Chorus]\nSing it')).toBe('[Chorus]\nSing it');
    expect(parseLyricsFile('a'.repeat(LYRICS_FILE_MAX_LENGTH + 50)).length).toBe(LYRICS_FILE_MAX_LENGTH);
    expect(parseLyricsFile('\n\n')).toBe('');
  });
});
