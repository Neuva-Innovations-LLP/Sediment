/**
 * services/__tests__/share-text.test.ts
 *
 * The plain text sent when sharing a text-only idea.
 */

import { getAudioMimeType } from '@/core/audio-files';

jest.mock('expo-sharing', () => ({}));
jest.mock('@/services/audio-storage', () => ({}));

// Imported after the mocks so the native modules are never loaded.
// eslint-disable-next-line import/first
import { createShareText } from '@/services/share-service';

describe('createShareText', () => {
  it('puts title, details and text on separate lines', () => {
    expect(createShareText({ title: 'Bridge idea', body: 'and the tide goes out', musicalKey: 'D minor', tempoBpm: 84 })).toBe(
      'Bridge idea\nDm · 84 bpm\n\nand the tide goes out'
    );
  });

  it('leaves out what is not set', () => {
    expect(createShareText({ title: null, body: 'just a line', musicalKey: null, tempoBpm: null })).toBe('just a line');
  });
});

describe('getAudioMimeType', () => {
  it('maps common extensions', () => {
    expect(getAudioMimeType('original.m4a')).toBe('audio/mp4');
    expect(getAudioMimeType('original.MP3')).toBe('audio/mpeg');
    expect(getAudioMimeType('original')).toBe('audio/*');
  });
});
