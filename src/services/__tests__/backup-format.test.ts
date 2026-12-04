/**
 * Tests for services/backup-format.ts: the open backup ZIP format.
 */

import { strToU8, zipSync } from 'fflate';

import { BACKUP_FORMAT_VERSION } from '@/core/constants';
import { fragmentToRow } from '@/data/row-mappers';
import {
  BackupFormatError,
  createBackupFileName,
  createLyricMarkdown,
  packBackup,
  unpackBackup,
} from '@/services/backup-format';
import { makeFragment } from '@/test-utils/fragment-factory';

describe('backup format', () => {
  const audioFragment = makeFragment({ id: 'AUDIO1', title: 'Evening hum · Tue', body: null });
  const textFragment = makeFragment({ id: 'TEXT1', kind: 'text', audioPath: null, durationMs: null, title: 'City', body: 'neon in the rain' });
  const audioBytes = new Uint8Array([1, 2, 3, 4, 5]);

  const packedBytes = packBackup({
    fragmentRows: [fragmentToRow(audioFragment), fragmentToRow(textFragment)],
    impressionRows: [
      { id: 'IMP1', fragment_id: 'AUDIO1', mode: 'tide', shown_at: 5, score: 1, propensity: 0.5, decision: 'rescue', decided_at: 6 },
    ],
    audioBytesByFragmentId: new Map([['AUDIO1', audioBytes]]),
    takeRows: [],
    takeAudioBytesByTakeId: new Map(),
    appVersion: '0.1.0',
    exportedAt: 1234,
  });

  it('round-trips fragments, impressions and audio', () => {
    const contents = unpackBackup(packedBytes);
    expect(contents.manifest).toMatchObject({
      format: 'sediment-backup',
      formatVersion: BACKUP_FORMAT_VERSION,
      appVersion: '0.1.0',
      exportedAt: 1234,
      fragmentCount: 2,
      impressionCount: 1,
    });
    expect(contents.fragmentRows).toEqual([fragmentToRow(audioFragment), fragmentToRow(textFragment)]);
    expect(contents.impressionRows).toHaveLength(1);
    expect(Array.from(contents.audioBytesByFragmentId.get('AUDIO1')!)).toEqual([1, 2, 3, 4, 5]);
    expect(contents.audioBytesByFragmentId.has('TEXT1')).toBe(false);
  });

  it('rejects a file that is not a ZIP', () => {
    expect(() => unpackBackup(new Uint8Array([9, 9, 9]))).toThrow(BackupFormatError);
  });

  it('rejects a ZIP without a Sediment manifest', () => {
    const otherZip = zipSync({ 'notes.txt': strToU8('hello') });
    expect(() => unpackBackup(otherZip)).toThrow('not a Sediment backup');
  });

  it('rejects backups from a newer format version', () => {
    const futureZip = zipSync({
      'manifest.json': strToU8(JSON.stringify({ format: 'sediment-backup', formatVersion: BACKUP_FORMAT_VERSION + 1 })),
      'db.json': strToU8('{}'),
    });
    expect(() => unpackBackup(futureZip)).toThrow('newer version');
  });

  it('writes human-readable lyric markdown only when there is text', () => {
    expect(createLyricMarkdown(fragmentToRow(textFragment))).toBe('# City\n\nneon in the rain\n');
    expect(createLyricMarkdown(fragmentToRow(audioFragment))).toBeNull();
  });

  it('keeps the real audio extension of imported files through a round trip', () => {
    const importedFragment = makeFragment({ id: 'MP3ONE', audioPath: 'fragments/MP3ONE/original.mp3' });
    const zipBytes = packBackup({
      fragmentRows: [fragmentToRow(importedFragment)],
      impressionRows: [],
      audioBytesByFragmentId: new Map([['MP3ONE', new Uint8Array([7, 7])]]),
      takeRows: [],
      takeAudioBytesByTakeId: new Map(),
      appVersion: '0.1.0',
      exportedAt: 1,
    });
    const contents = unpackBackup(zipBytes);
    expect(contents.audioFileNameByFragmentId?.get('MP3ONE')).toBe('original.mp3');
    expect(Array.from(contents.audioBytesByFragmentId.get('MP3ONE')!)).toEqual([7, 7]);
  });

  it('round-trips takes with their own file names (format v2)', () => {
    const lyricFragment = makeFragment({ id: 'SONG1', kind: 'mixed', body: 'verse one', audioPath: 'fragments/SONG1/original.m4a' });
    const takeRow = {
      id: 'TAKE1',
      fragment_id: 'SONG1',
      audio_path: 'fragments/SONG1/take-TAKE1.mp3',
      duration_ms: 3000,
      created_at: 9,
      label: 'Chorus, slower',
    };
    const zipBytes = packBackup({
      fragmentRows: [fragmentToRow(lyricFragment)],
      impressionRows: [],
      audioBytesByFragmentId: new Map([['SONG1', new Uint8Array([1])]]),
      takeRows: [takeRow],
      takeAudioBytesByTakeId: new Map([['TAKE1', new Uint8Array([4, 2])]]),
      appVersion: '0.2.0',
      exportedAt: 2,
    });
    const contents = unpackBackup(zipBytes);
    expect(contents.manifest.takeCount).toBe(1);
    expect(contents.takeRows).toEqual([takeRow]);
    expect(contents.takeAudioFileNameByTakeId?.get('TAKE1')).toBe('take-TAKE1.mp3');
    expect(Array.from(contents.takeAudioBytesByTakeId.get('TAKE1')!)).toEqual([4, 2]);
    // The take file must not be mistaken for the main recording.
    expect(contents.audioFileNameByFragmentId?.get('SONG1')).toBe('original.m4a');
  });

  it('reads version 1 backups, which have no takes', () => {
    const versionOneZip = zipSync({
      'manifest.json': strToU8(JSON.stringify({ format: 'sediment-backup', formatVersion: 1 })),
      'db.json': strToU8(JSON.stringify({ fragments: [fragmentToRow(textFragment)], impressions: [] })),
    });
    const contents = unpackBackup(versionOneZip);
    expect(contents.fragmentRows).toHaveLength(1);
    expect(contents.takeRows).toEqual([]);
  });

  it('names files by local date and time', () => {
    expect(createBackupFileName(new Date(2026, 11, 4, 9, 5).getTime())).toBe('sediment-backup-2026-12-04-0905.zip');
  });
});
