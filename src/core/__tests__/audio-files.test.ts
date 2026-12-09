/**
 * Tests for core/audio-files.ts: extensions, file names, timestamp normalisation.
 */

import {
  choosePickedFileName,
  getAudioFileExtension,
  getFileNameFromPath,
  getLabelFromFileName,
  getOriginalAudioFileName,
  isDocumentIdName,
  isOriginalAudioFileName,
  normalizeFileTimestamp,
} from '@/core/audio-files';

describe('getAudioFileExtension', () => {
  it('keeps the real extension, lowercased', () => {
    expect(getAudioFileExtension('Voice 012.MP3')).toBe('mp3');
    expect(getAudioFileExtension('note.opus')).toBe('opus');
  });

  it('falls back to the MIME type when the name has no extension', () => {
    expect(getAudioFileExtension('Recording 5', 'audio/mpeg')).toBe('mp3');
    expect(getAudioFileExtension('Recording 5', 'audio/ogg; codecs=opus')).toBe('ogg');
  });

  it('falls back to m4a for unknown files and rejects odd extensions', () => {
    expect(getAudioFileExtension('Recording 5')).toBe('m4a');
    expect(getAudioFileExtension('weird.name.withaverylongext')).toBe('m4a');
    expect(getAudioFileExtension('bad.m p3')).toBe('m4a');
  });
});

describe('file names', () => {
  it('builds and recognises original.<ext>', () => {
    expect(getOriginalAudioFileName()).toBe('original.m4a');
    expect(getOriginalAudioFileName('mp3')).toBe('original.mp3');
    expect(isOriginalAudioFileName('original.opus')).toBe(true);
    expect(isOriginalAudioFileName('lyric.md')).toBe(false);
  });

  it('takes the last path segment', () => {
    expect(getFileNameFromPath('fragments/ABC/original.mp3')).toBe('original.mp3');
  });
});

describe('normalizeFileTimestamp', () => {
  const NOW_MS = Date.UTC(2026, 11, 4);

  it('keeps a plausible millisecond timestamp', () => {
    const lastYearMs = Date.UTC(2025, 5, 1);
    expect(normalizeFileTimestamp(lastYearMs, NOW_MS)).toBe(lastYearMs);
  });

  it('converts a timestamp reported in seconds', () => {
    const lastYearMs = Date.UTC(2025, 5, 1);
    expect(normalizeFileTimestamp(lastYearMs / 1000, NOW_MS)).toBe(lastYearMs);
  });

  it('falls back to now for missing, zero or implausible dates', () => {
    expect(normalizeFileTimestamp(undefined, NOW_MS)).toBe(NOW_MS);
    expect(normalizeFileTimestamp(0, NOW_MS)).toBe(NOW_MS);
    expect(normalizeFileTimestamp(5000, NOW_MS)).toBe(NOW_MS);
  });

  it('clamps future dates to now', () => {
    expect(normalizeFileTimestamp(NOW_MS + 1_000_000, NOW_MS)).toBe(NOW_MS);
  });
});

describe('document id names', () => {
  it('spots Android document ids and leaves real names alone', () => {
    expect(isDocumentIdName('msf:1000454829')).toBe(true);
    expect(isDocumentIdName('video:42')).toBe(true);
    expect(isDocumentIdName('1000454829')).toBe(true);
    expect(isDocumentIdName('Vocals FINAL.wav')).toBe(false);
    expect(isDocumentIdName('1999')).toBe(false);
    expect(isDocumentIdName('Audio: intro')).toBe(false);
  });

  it('gives no label for a document id', () => {
    expect(getLabelFromFileName('msf:1000454829')).toBeNull();
    expect(getLabelFromFileName('Live at home.mp4')).toBe('Live at home');
  });
});

describe('choosePickedFileName', () => {
  it('prefers the display name and skips document ids', () => {
    expect(choosePickedFileName('Demo vocals.mp3', 'msf:1000454829')).toBe('Demo vocals.mp3');
    expect(choosePickedFileName('msf:1000454829', 'Demo%20vocals.mp3')).toBe('Demo vocals.mp3');
    expect(choosePickedFileName(null, 'primary%3AMusic%2FSong.wav')).toBe('Song.wav');
    expect(choosePickedFileName('primary:Song.wav', null)).toBe('Song.wav');
  });

  it('falls back when nothing usable is given', () => {
    expect(choosePickedFileName('msf:12345678', '1000454829')).toBe('Audio file');
    expect(choosePickedFileName(undefined, '')).toBe('Audio file');
  });
});
