/**
 * engines/__tests__/music-queue.test.ts
 *
 * Song library rules, track conversion, shuffle and repeat.
 */

import { createSeededRandom } from '@/core/random';
import { buildSongList, fragmentToTrack, getNextRepeatMode, getTotalDurationMs, shuffleKeepingFirst } from '@/engines/music-queue';
import { makeFragment } from '@/test-utils/fragment-factory';

describe('buildSongList', () => {
  it('lists titled ideas with a recording, A to Z, leaving out hums and released ideas', () => {
    const songs = buildSongList([
      makeFragment({ id: 'B', title: 'harbour' }),
      makeFragment({ id: 'A', title: 'Anchor' }),
      makeFragment({ id: 'HUM', title: null }),
      makeFragment({ id: 'BLANK', title: '  ' }),
      makeFragment({ id: 'GONE', title: 'Gone', state: 'released' }),
      makeFragment({ id: 'TEXT', title: 'Words only', audioPath: null, kind: 'text' }),
    ]);
    expect(songs.map((song) => song.trackId)).toEqual(['A', 'B']);
  });
});

describe('fragmentToTrack', () => {
  it('carries the subtitle, tempo and lyrics', () => {
    const track = fragmentToTrack(makeFragment({ id: 'S', title: 'Song', musicalKey: 'A minor', tempoBpm: 92, body: 'la la' }));
    expect(track).toMatchObject({ title: 'Song', tempoBpm: 92, lyrics: 'la la' });
    expect(track?.subtitle).toContain('92');
  });

  it('returns null without a recording', () => {
    expect(fragmentToTrack(makeFragment({ audioPath: null, kind: 'text' }))).toBeNull();
  });
});

describe('shuffleKeepingFirst', () => {
  const tracks = ['a', 'b', 'c', 'd', 'e'].map((id) => fragmentToTrack(makeFragment({ id, title: id }))!);

  it('keeps the chosen track first and every track once', () => {
    const shuffled = shuffleKeepingFirst(tracks, 2, createSeededRandom(1));
    expect(shuffled[0].trackId).toBe('c');
    expect([...shuffled.map((track) => track.trackId)].sort()).toEqual(['a', 'b', 'c', 'd', 'e']);
  });

  it('handles an empty queue', () => {
    expect(shuffleKeepingFirst([], 0, Math.random)).toEqual([]);
  });
});

describe('repeat and duration', () => {
  it('cycles off → all → one → off', () => {
    expect(getNextRepeatMode('off')).toBe('all');
    expect(getNextRepeatMode('all')).toBe('one');
    expect(getNextRepeatMode('one')).toBe('off');
  });

  it('adds known durations', () => {
    const track = fragmentToTrack(makeFragment({ id: 'x', title: 'x', durationMs: 1500 }))!;
    expect(getTotalDurationMs([track, { ...track, durationMs: null }, track])).toBe(3000);
  });
});
