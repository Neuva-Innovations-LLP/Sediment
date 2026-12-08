/**
 * engines/__tests__/lyric-tools.test.ts
 */

import { analyseLyrics, countLineSyllables, countSyllables, getRhymeKey } from '@/engines/lyric-tools';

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
