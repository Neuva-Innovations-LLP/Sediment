/**
 * engines/__tests__/listen-queue.test.ts
 *
 * Which recordings each Listen source plays, and in what order.
 */

import { DAY_MS } from '@/core/constants';
import { createSeededRandom } from '@/core/random';
import type { Take } from '@/core/types';
import { buildListenQueue, SHUFFLE_QUEUE_SIZE } from '@/engines/listen-queue';
import { makeFragment } from '@/test-utils/fragment-factory';

const NOW_MS = 400 * DAY_MS;

/** A take for a fragment, created at `createdAt`. */
function makeTake(id: string, fragmentId: string, createdAt: number, label: string | null = null, kind: Take['kind'] = 'take'): Take {
  return { id, fragmentId, audioPath: `fragments/${fragmentId}/take-${id}.m4a`, durationMs: 1000, createdAt, label, kind };
}

describe('buildListenQueue', () => {
  it('plays Workbench ideas most recently touched first, each with its takes in order', () => {
    const olderSong = makeFragment({ id: 'OLD', state: 'workbench', lastTouchedAt: 10 });
    const newerSong = makeFragment({ id: 'NEW', state: 'workbench', lastTouchedAt: 20 });
    const takes = [makeTake('T2', 'NEW', 6, 'Bridge'), makeTake('T1', 'NEW', 5)];

    const queue = buildListenQueue('workbench', [olderSong, newerSong], takes, NOW_MS, Math.random);
    expect(queue.map((track) => track.trackId)).toEqual(['NEW', 'T1', 'T2', 'OLD']);
    expect(queue.map((track) => track.takeName)).toEqual([null, 'Take 2', 'Bridge', null]);
  });

  it('leaves stems and videos out of audio queues', () => {
    const song = makeFragment({ id: 'SONG', state: 'workbench' });
    const takes = [makeTake('STEM', 'SONG', 1, 'Vocals', 'stem'), makeTake('VID', 'SONG', 2, null, 'video'), makeTake('T1', 'SONG', 3)];
    const queue = buildListenQueue('workbench', [song], takes, NOW_MS, Math.random);
    expect(queue.map((track) => track.trackId)).toEqual(['SONG', 'T1']);
    expect(queue[1].takeName).toBe('Take 2');
  });

  it('includes takes of a lyric idea that has no main recording', () => {
    const lyricOnly = makeFragment({ id: 'LYRIC', state: 'workbench', audioPath: null, kind: 'text' });
    const queue = buildListenQueue('workbench', [lyricOnly], [makeTake('T1', 'LYRIC', 1)], NOW_MS, Math.random);
    expect(queue.map((track) => track.trackId)).toEqual(['T1']);
  });

  it('limits Recent to the last three days, newest first', () => {
    const today = makeFragment({ id: 'TODAY', createdAt: NOW_MS - DAY_MS / 2 });
    const yesterday = makeFragment({ id: 'YESTERDAY', createdAt: NOW_MS - DAY_MS });
    const lastMonth = makeFragment({ id: 'MONTH', createdAt: NOW_MS - 30 * DAY_MS });
    const queue = buildListenQueue('recent', [yesterday, lastMonth, today], [], NOW_MS, Math.random);
    expect(queue.map((track) => track.trackId)).toEqual(['TODAY', 'YESTERDAY']);
  });

  it('shuffles only sinking ideas with audio, one track each, capped', () => {
    const sinkingIdeas = Array.from({ length: SHUFFLE_QUEUE_SIZE + 10 }, (_, index) => makeFragment({ id: `S${index}` }));
    const released = makeFragment({ id: 'GONE', state: 'released' });
    const textOnly = makeFragment({ id: 'TEXT', audioPath: null, kind: 'text' });
    const takes = [makeTake('T1', 'S0', 1)];

    const queue = buildListenQueue('shuffle', [...sinkingIdeas, released, textOnly], takes, NOW_MS, createSeededRandom(7));
    const trackIds = queue.map((track) => track.trackId);
    expect(queue).toHaveLength(SHUFFLE_QUEUE_SIZE);
    expect(new Set(trackIds).size).toBe(SHUFFLE_QUEUE_SIZE);
    expect(trackIds).not.toContain('GONE');
    expect(trackIds).not.toContain('TEXT');
    expect(trackIds).not.toContain('T1');
  });

  it('shuffles the same way for the same seed', () => {
    const sinkingIdeas = Array.from({ length: 8 }, (_, index) => makeFragment({ id: `S${index}` }));
    const firstOrder = buildListenQueue('shuffle', sinkingIdeas, [], NOW_MS, createSeededRandom(3)).map((track) => track.trackId);
    const secondOrder = buildListenQueue('shuffle', sinkingIdeas, [], NOW_MS, createSeededRandom(3)).map((track) => track.trackId);
    expect(firstOrder).toEqual(secondOrder);
  });

  it('never plays released ideas from the Workbench or Recent', () => {
    const released = makeFragment({ id: 'GONE', state: 'released', createdAt: NOW_MS - 1000 });
    expect(buildListenQueue('recent', [released], [], NOW_MS, Math.random)).toEqual([]);
    expect(buildListenQueue('workbench', [released], [], NOW_MS, Math.random)).toEqual([]);
  });
});
