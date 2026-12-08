/**
 * engines/__tests__/chord-theory.test.ts
 */

import {
  buildProgressionSamples,
  getCapoOptions,
  getDiatonicChords,
  getProgressions,
  guessSheetKey,
  isChordLine,
  isChordSymbol,
  transposeChordSheet,
  transposeChordSymbol,
} from '@/engines/chord-theory';

describe('getDiatonicChords', () => {
  it('lists the chords of C major', () => {
    expect(getDiatonicChords('C', 'major').map((chord) => chord.name)).toEqual(['C', 'Dm', 'Em', 'F', 'G', 'Am', 'B°']);
    expect(getDiatonicChords('C', 'major').map((chord) => chord.numeral)).toEqual(['I', 'ii', 'iii', 'IV', 'V', 'vi', 'vii°']);
  });

  it('lists the chords of A minor and spells their notes', () => {
    const chords = getDiatonicChords('A', 'minor');
    expect(chords.map((chord) => chord.name)).toEqual(['Am', 'B°', 'C', 'Dm', 'Em', 'F', 'G']);
    expect(chords[0].notes).toEqual(['A', 'C', 'E']);
  });

  it('works in keys with accidentals', () => {
    expect(getDiatonicChords('E♭', 'major').map((chord) => chord.name)).toEqual(['E♭', 'Fm', 'Gm', 'A♭', 'B♭', 'Cm', 'D°']);
  });
});

describe('getProgressions', () => {
  it('fills in the pop progression in G', () => {
    const pop = getProgressions('G', 'major')[0];
    expect(pop.chords.map((chord) => chord.name)).toEqual(['G', 'D', 'Em', 'C']);
  });
});

describe('getCapoOptions', () => {
  it('suggests G shapes with capo 2 for A major', () => {
    const options = getCapoOptions('A', 'major');
    expect(options[2]).toEqual({ capo: 2, shapeKey: 'G major', isEasy: true });
    expect(options[0].isEasy).toBe(true);
  });
});

describe('transposeChordSymbol', () => {
  it('moves roots, keeps the chord type, and moves bass notes', () => {
    expect(transposeChordSymbol('C', 2)).toBe('D');
    expect(transposeChordSymbol('Am7', 3)).toBe('Cm7');
    expect(transposeChordSymbol('F#m7b5', 1)).toBe('Gm7b5');
    expect(transposeChordSymbol('D/F#', -2)).toBe('C/E');
    expect(transposeChordSymbol('Bbsus4', 2)).toBe('Csus4');
    expect(transposeChordSymbol('Cmaj7', 1)).toBe('C#maj7');
  });

  it('spells with sharps or flats on request', () => {
    expect(transposeChordSymbol('C', 1, 'flats')).toBe('Db');
    expect(transposeChordSymbol('C', 3, 'sharps')).toBe('D#');
  });

  it('leaves words alone', () => {
    expect(transposeChordSymbol('Hello', 2)).toBe('Hello');
  });
});

describe('chord sheets', () => {
  it('recognises chord lines but not lyric lines', () => {
    expect(isChordLine('G      D     Em   C')).toBe(true);
    expect(isChordLine('A day in the life')).toBe(false);
    expect(isChordLine('')).toBe(false);
    expect(isChordSymbol('Am')).toBe(true);
    expect(isChordSymbol('Am I')).toBe(false);
  });

  it('transposes chord lines, keeps them over the words, and leaves lyrics', () => {
    const sheet = ['G       D', 'Here comes the sun', 'A day [Em]with a [C]chord'].join('\n');
    expect(transposeChordSheet(sheet, 2).split('\n')).toEqual(['A       E', 'Here comes the sun', 'A day [F#m]with a [D]chord']);
  });

  it('guesses the key from the first chord', () => {
    expect(guessSheetKey('Verse\nAm   F   C   G\nwords')).toBe('A minor');
    expect(guessSheetKey('[D]Hello there')).toBe('D major');
    expect(guessSheetKey('no chords here')).toBeNull();
  });
});

describe('buildProgressionSamples', () => {
  it('makes one bar per chord, quiet at both ends so it loops cleanly', () => {
    const samples = buildProgressionSamples([{ rootIndex: 0, quality: 'major' }, { rootIndex: 7, quality: 'major' }], 120);
    expect(samples.length).toBe(Math.round(2 * 22050) * 2);
    expect(Math.abs(samples[0])).toBeLessThan(0.01);
    expect(Math.abs(samples[samples.length - 1])).toBeLessThan(0.01);
    expect(Math.max(...Array.from(samples.subarray(0, 2000)).map(Math.abs))).toBeGreaterThan(0.1);
  });
});
