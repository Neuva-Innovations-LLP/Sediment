/**
 * engines/__tests__/playlist-order.test.ts
 *
 * Resolving playlist items to files, and reordering.
 */

import type { PlaylistItem, Take } from '@/core/types';
import { buildAddableRecordings, getNextEntryIndex, moveItemInOrder, resolvePlaylistEntries } from '@/engines/playlist-order';
import { makeFragment } from '@/test-utils/fragment-factory';

function makeItem(id: string, fragmentId: string, takeId: string | null, position: number): PlaylistItem {
  return { id, playlistId: 'P', fragmentId, takeId, position, addedAt: 0 };
}

function makeTake(id: string, fragmentId: string, kind: Take['kind'], label: string | null = null): Take {
  return { id, fragmentId, audioPath: `fragments/${fragmentId}/take-${id}.mp4`, durationMs: null, createdAt: 0, label, kind };
}

describe('resolvePlaylistEntries', () => {
  const song = makeFragment({ id: 'SONG', title: 'Harbour' });
  const lyricOnly = makeFragment({ id: 'LYRIC', audioPath: null, kind: 'text' });
  const released = makeFragment({ id: 'GONE', state: 'released' });
  const fragmentsById = new Map([song, lyricOnly, released].map((fragment) => [fragment.id, fragment]));
  const video = makeTake('VID', 'SONG', 'video', 'Rehearsal');
  const takesById = new Map([[video.id, video]]);

  it('orders by position and resolves main recordings and takes', () => {
    const entries = resolvePlaylistEntries(
      [makeItem('B', 'SONG', 'VID', 2), makeItem('A', 'SONG', null, 1)],
      fragmentsById,
      takesById
    );
    expect(entries.map((entry) => entry.itemId)).toEqual(['A', 'B']);
    expect(entries[0]).toMatchObject({ title: 'Harbour', detail: null, isVideo: false });
    expect(entries[1]).toMatchObject({ detail: 'Rehearsal', isVideo: true, mediaPath: video.audioPath });
  });

  it('skips items whose target is gone', () => {
    const entries = resolvePlaylistEntries(
      [
        makeItem('1', 'MISSING', null, 1),
        makeItem('2', 'LYRIC', null, 2),
        makeItem('3', 'GONE', null, 3),
        makeItem('4', 'SONG', 'DELETED_TAKE', 4),
      ],
      fragmentsById,
      takesById
    );
    expect(entries).toEqual([]);
  });
});

describe('moveItemInOrder', () => {
  it('swaps with the neighbour', () => {
    expect(moveItemInOrder(['a', 'b', 'c'], 'b', -1)).toEqual(['b', 'a', 'c']);
    expect(moveItemInOrder(['a', 'b', 'c'], 'b', 1)).toEqual(['a', 'c', 'b']);
  });

  it('does nothing past either end', () => {
    expect(moveItemInOrder(['a', 'b'], 'a', -1)).toEqual(['a', 'b']);
    expect(moveItemInOrder(['a', 'b'], 'b', 1)).toEqual(['a', 'b']);
  });
});

describe('getNextEntryIndex', () => {
  it('advances, stops at the end, or wraps when looping', () => {
    expect(getNextEntryIndex(0, 3, false)).toBe(1);
    expect(getNextEntryIndex(2, 3, false)).toBeNull();
    expect(getNextEntryIndex(2, 3, true)).toBe(0);
    expect(getNextEntryIndex(0, 0, true)).toBeNull();
  });
});

describe('buildAddableRecordings', () => {
  it('lists songs A to Z, then untitled recordings newest first, each with its takes', () => {
    const zebra = makeFragment({ id: 'Z', title: 'Zebra' });
    const apple = makeFragment({ id: 'A', title: 'apple' });
    const oldHum = makeFragment({ id: 'OLD', title: null, createdAt: 1 });
    const newHum = makeFragment({ id: 'NEW', title: '  ', createdAt: 2 });
    const take = { ...makeTake('T1', 'A', 'take'), createdAt: 5 };
    const video = { ...makeTake('V1', 'A', 'video', 'Live'), createdAt: 9 };
    const keys = buildAddableRecordings([zebra, oldHum, apple, newHum], [video, take]).map((recording) => recording.key);
    expect(keys).toEqual(['A', 'A:T1', 'A:V1', 'Z', 'NEW', 'OLD']);
  });

  it('names takes, marks videos and songs, and skips released or silent ideas', () => {
    const song = makeFragment({ id: 'S', title: 'Song' });
    const lyric = makeFragment({ id: 'L', title: 'Words', audioPath: null, kind: 'text' });
    const gone = makeFragment({ id: 'G', title: 'Gone', state: 'released' });
    const recordings = buildAddableRecordings([song, lyric, gone], [makeTake('T', 'S', 'take'), makeTake('V', 'S', 'video')]);
    expect(recordings.map((recording) => [recording.key, recording.detail, recording.isVideo, recording.isSong])).toEqual([
      ['S', null, false, true],
      ['S:T', 'Take 2', false, true],
      ['S:V', 'Video', true, true],
    ]);
  });
});
