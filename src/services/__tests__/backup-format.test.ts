/**
 * Tests for services/backup-format.ts: the open backup ZIP format.
 */

import { strToU8, unzipSync, zipSync } from 'fflate';

import { BACKUP_FORMAT_VERSION } from '@/core/constants';
import { fragmentToRow } from '@/data/row-mappers';
import {
  BackupFormatError,
  createBackupFileName,
  createLyricMarkdown,
  getBackupAudioEntries,
  getBackupTextEntries,
  isDatedBackupFileName,
  isDuplicateFolderBackupFileName,
  isLegacyLibraryFolderName,
  packBackup,
  packBackupInStepsAsync,
  readBackupManifest,
  readBackupEntries,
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

  it('reads a library folder (the same layout, unzipped) like a ZIP', () => {
    const rows = { fragmentRows: [fragmentToRow(audioFragment), fragmentToRow(textFragment)], impressionRows: [], takeRows: [] };
    const folderFiles: Record<string, Uint8Array> = {};
    for (const [entryPath, text] of Object.entries(getBackupTextEntries(rows, { appVersion: '0.1.0', exportedAt: 99 }))) folderFiles[entryPath] = strToU8(text);
    const audioEntries = getBackupAudioEntries(rows);
    const phoneFileName = audioFragment.audioPath!.split('/').pop()!;
    const extension = phoneFileName.slice(phoneFileName.lastIndexOf('.'));
    expect(audioEntries).toEqual([
      { entryPath: `fragments/AUDIO1/Evening hum · Tue${extension}`, audioPath: audioFragment.audioPath, phoneFileName, fragmentId: 'AUDIO1', takeId: null },
    ]);
    folderFiles[audioEntries[0].entryPath] = audioBytes;

    const contents = readBackupEntries(folderFiles);
    expect(contents.fragmentRows).toHaveLength(2);
    expect(Array.from(contents.audioBytesByFragmentId.get('AUDIO1')!)).toEqual([1, 2, 3, 4, 5]);
    expect(Object.keys(folderFiles)).toContain('fragments/TEXT1/lyric.md');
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

  it('names recordings after the song, unique within the folder (format v4)', () => {
    const song = makeFragment({ id: 'SONG9', title: 'Harbour: Lights?', audioPath: 'fragments/SONG9/original.mp3' });
    const untitled = makeFragment({ id: 'HUM1', title: null, audioPath: 'fragments/HUM1/original.m4a' });
    const takeRow = (id: string, label: string | null, createdAt: number, kind = 'take') => ({
      id,
      fragment_id: 'SONG9',
      audio_path: `fragments/SONG9/take-${id}.wav`,
      duration_ms: null,
      created_at: createdAt,
      label,
      kind,
    });
    const entries = getBackupAudioEntries({
      fragmentRows: [fragmentToRow(song), fragmentToRow(untitled)],
      takeRows: [takeRow('T2', 'Vocals', 2), takeRow('T1', 'vocals', 1), takeRow('T3', null, 3, 'stem')],
    });
    expect(entries.map((entry) => entry.entryPath)).toEqual([
      'fragments/SONG9/Harbour Lights.mp3',
      'fragments/HUM1/original.m4a',
      'fragments/SONG9/Harbour Lights - vocals.wav',
      'fragments/SONG9/Harbour Lights - Vocals (2).wav',
      'fragments/SONG9/Harbour Lights - Stem.wav',
    ]);

    // Restored files get their phone names back.
    const zipEntries = unzipSync(
      packBackup({
        fragmentRows: [fragmentToRow(song)],
        impressionRows: [],
        audioBytesByFragmentId: new Map([['SONG9', new Uint8Array([3])]]),
        takeRows: [takeRow('T1', 'Vocals', 1)],
        takeAudioBytesByTakeId: new Map([['T1', new Uint8Array([5])]]),
        appVersion: '0.4.0',
        exportedAt: 7,
      })
    );
    expect(Object.keys(zipEntries)).toContain('fragments/SONG9/Harbour Lights.mp3');
    const contents = readBackupEntries(zipEntries);
    expect(contents.audioFileNameByFragmentId?.get('SONG9')).toBe('original.mp3');
    expect(contents.takeAudioFileNameByTakeId?.get('T1')).toBe('take-T1.wav');
    expect(Array.from(contents.takeAudioBytesByTakeId.get('T1')!)).toEqual([5]);
  });

  it('still reads folders written with the old fixed names', () => {
    const song = makeFragment({ id: 'OLD1', title: 'Old song', audioPath: 'fragments/OLD1/original.m4a' });
    const rows = { fragmentRows: [fragmentToRow(song)], impressionRows: [], takeRows: [] };
    const files: Record<string, Uint8Array> = {};
    for (const [entryPath, text] of Object.entries(getBackupTextEntries(rows, { appVersion: '0.3.0', exportedAt: 1 }))) files[entryPath] = strToU8(text);
    files['fragments/OLD1/original.m4a'] = new Uint8Array([8]);
    const contents = readBackupEntries(files);
    expect(contents.audioFileNameByFragmentId?.get('OLD1')).toBe('original.m4a');
    expect(Array.from(contents.audioBytesByFragmentId.get('OLD1')!)).toEqual([8]);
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

  it('round-trips videos, stems and playlists (format v3)', () => {
    const song = makeFragment({ id: 'SONG2', audioPath: 'fragments/SONG2/original.m4a' });
    const videoRow = {
      id: 'VID1',
      fragment_id: 'SONG2',
      audio_path: 'fragments/SONG2/take-VID1.mp4',
      duration_ms: null,
      created_at: 3,
      label: 'Rehearsal',
      kind: 'video',
    };
    const playlistRow = { id: 'PL1', name: 'Set list', created_at: 4 };
    const playlistItemRow = { id: 'IT1', playlist_id: 'PL1', fragment_id: 'SONG2', take_id: 'VID1', position: 0, added_at: 5 };
    const contents = unpackBackup(
      packBackup({
        fragmentRows: [fragmentToRow(song)],
        impressionRows: [],
        audioBytesByFragmentId: new Map(),
        takeRows: [videoRow],
        takeAudioBytesByTakeId: new Map([['VID1', new Uint8Array([9])]]),
        playlistRows: [playlistRow],
        playlistItemRows: [playlistItemRow],
        appVersion: '0.3.0',
        exportedAt: 6,
      })
    );
    expect(contents.takeRows[0].kind).toBe('video');
    expect(contents.takeAudioFileNameByTakeId?.get('VID1')).toBe('take-VID1.mp4');
    expect(contents.manifest.playlistCount).toBe(1);
    expect(contents.playlistRows).toEqual([playlistRow]);
    expect(contents.playlistItemRows).toEqual([playlistItemRow]);
  });

  it('reads version 1 backups, which have no takes', () => {
    const versionOneZip = zipSync({
      'manifest.json': strToU8(JSON.stringify({ format: 'sediment-backup', formatVersion: 1 })),
      'db.json': strToU8(JSON.stringify({ fragments: [fragmentToRow(textFragment)], impressions: [] })),
    });
    const contents = unpackBackup(versionOneZip);
    expect(contents.fragmentRows).toHaveLength(1);
    expect(contents.takeRows).toEqual([]);
    expect(contents.playlistRows).toEqual([]);
  });

  it('names files by local date and time', () => {
    expect(createBackupFileName(new Date(2026, 11, 4, 9, 5).getTime())).toBe('sediment-backup-2026-12-04-0905.zip');
  });
});

describe('isDatedBackupFileName', () => {
  it('matches the dated names earlier versions saved, and their numbered copies', () => {
    expect(isDatedBackupFileName(createBackupFileName(Date.UTC(2026, 2, 14, 9, 30)))).toBe(true);
    expect(isDatedBackupFileName('sediment-backup-2026-03-14-0930 (1).zip')).toBe(true);
  });

  it('leaves the current backup and other files alone', () => {
    expect(isDatedBackupFileName('Sediment backup.zip')).toBe(false);
    expect(isDatedBackupFileName('sediment-backup-notes.zip')).toBe(false);
    expect(isDatedBackupFileName('holiday-2026-03-14-0930.zip')).toBe(false);
  });
});

describe('packing a backup in steps', () => {
  const audioFragment = makeFragment({ id: 'STEP1', title: 'Harbour Lights', body: 'line one', audioPath: 'fragments/STEP1/original.m4a' });
  const silentFragment = makeFragment({ id: 'STEP2', title: 'Lost file', audioPath: 'fragments/STEP2/original.m4a' });
  const rows = { fragmentRows: [fragmentToRow(audioFragment), fragmentToRow(silentFragment)], impressionRows: [], takeRows: [] };
  // Bigger than one slice, so the slicing is exercised.
  const bigAudio = new Uint8Array(600 * 1024).map((_, index) => index % 251);

  it('makes a ZIP that restores like packBackup, yielding between slices', async () => {
    let yieldCount = 0;
    const { zipBytes, missingCount } = await packBackupInStepsAsync({
      rows,
      appVersion: '0.1.2',
      exportedAt: 77,
      readAudioBytesAsync: async (audioPath) => (audioPath === audioFragment.audioPath ? bigAudio : null),
      yieldAsync: async () => {
        yieldCount += 1;
      },
    });
    expect(missingCount).toBe(1);
    expect(yieldCount).toBeGreaterThan(2);
    const contents = unpackBackup(zipBytes);
    expect(contents.fragmentRows).toHaveLength(2);
    expect(contents.audioBytesByFragmentId.get('STEP1')).toEqual(bigAudio);
    expect(contents.audioBytesByFragmentId.has('STEP2')).toBe(false);
    expect(readBackupManifest(zipBytes)).toMatchObject({ format: 'sediment-backup', appVersion: '0.1.2', exportedAt: 77, fragmentCount: 2 });
  });

  it('reads no manifest from a ZIP that is not a backup', () => {
    expect(readBackupManifest(zipSync({ 'notes.txt': strToU8('hi') }))).toBeNull();
    expect(readBackupManifest(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});

describe('folder leftovers from older versions', () => {
  it('spots "(1)" copies of the folder backup', () => {
    expect(isDuplicateFolderBackupFileName('Sediment backup (1).zip')).toBe(true);
    expect(isDuplicateFolderBackupFileName('Sediment backup.zip')).toBe(false);
  });

  it('spots the old library folders', () => {
    expect(isLegacyLibraryFolderName('Sediment library')).toBe(true);
    expect(isLegacyLibraryFolderName('Sediment library (3)')).toBe(true);
    expect(isLegacyLibraryFolderName('Sediment library notes')).toBe(false);
  });
});
