/**
 * engines/__tests__/folder-mirror.test.ts
 *
 * The library folder is changed only where the phone's library changed.
 */

import { fingerprintStoredFile, fingerprintText, forgetMissingFolders, planMirror } from '@/engines/folder-mirror';

describe('planMirror', () => {
  it('writes everything the first time', () => {
    const plan = planMirror(
      [
        { path: 'db.json', fingerprint: 'a' },
        { path: 'fragments/1/original.m4a', fingerprint: 'b' },
      ],
      {}
    );
    expect(plan).toEqual({ toWrite: ['db.json', 'fragments/1/original.m4a'], toDelete: [] });
  });

  it('writes only what changed and deletes what is gone', () => {
    const plan = planMirror(
      [
        { path: 'db.json', fingerprint: 'new' },
        { path: 'fragments/1/original.m4a', fingerprint: 'same' },
      ],
      { 'db.json': 'old', 'fragments/1/original.m4a': 'same', 'fragments/2/original.mp3': 'x' }
    );
    expect(plan).toEqual({ toWrite: ['db.json'], toDelete: ['fragments/2/original.mp3'] });
  });
});

describe('fingerprints', () => {
  it('change when text changes, and not otherwise', () => {
    expect(fingerprintText('hello')).toBe(fingerprintText('hello'));
    expect(fingerprintText('hello')).not.toBe(fingerprintText('hellp'));
    expect(fingerprintText('')).toBe('t0-811c9dc5');
  });

  it('change when a stored file is rewritten', () => {
    expect(fingerprintStoredFile(100, 5)).not.toBe(fingerprintStoredFile(100, 6));
    expect(fingerprintStoredFile(100, null)).toBe('f100-0');
  });
});

describe('forgetMissingFolders', () => {
  it('forgets files in idea folders deleted from the library folder', () => {
    const record = { 'db.json': 'a', 'fragments/1/original.m4a': 'b', 'fragments/2/lyric.md': 'c' };
    expect(forgetMissingFolders(record, new Set(['1']))).toEqual({ 'db.json': 'a', 'fragments/1/original.m4a': 'b' });
  });
});
