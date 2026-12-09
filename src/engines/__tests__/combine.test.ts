/**
 * engines/__tests__/combine.test.ts
 *
 * Combining one idea into another: files, lyrics, details and the original.
 */

import type { Take } from '@/core/types';
import { getCombineTargets, mergeLyrics, planCombine } from '@/engines/combine';
import { makeFragment } from '@/test-utils/fragment-factory';

const NOW_MS = 1_000_000;

function makeTake(id: string, kind: Take['kind'], createdAt: number, label: string | null = null): Take {
  return { id, fragmentId: 'SOURCE', audioPath: `fragments/SOURCE/take-${id}.m4a`, durationMs: 2000, createdAt, label, kind };
}

describe('mergeLyrics', () => {
  it('adds the source text under a heading, keeping the target text', () => {
    expect(mergeLyrics('Verse one\n', 'A new line', 'Night bus')).toBe('Verse one\n\n— from “Night bus” —\nA new line');
  });
  it('uses the source text alone when the target has none', () => {
    expect(mergeLyrics(null, 'Hook', 'Old idea')).toBe('— from “Old idea” —\nHook');
  });
  it('leaves the target alone when the source has no text', () => {
    expect(mergeLyrics('Verse', '  ', 'X')).toBe('Verse');
  });
});

describe('planCombine', () => {
  const target = makeFragment({ id: 'TARGET', state: 'workbench', title: 'Harbour', body: 'Verse', musicalKey: null, tempoBpm: 96, kind: 'mixed' });

  it('copies the recording and every take, labelled with the source', () => {
    const source = makeFragment({ id: 'SOURCE', title: 'Night bus', audioPath: 'fragments/SOURCE/original.m4a', durationMs: 5000 });
    const takes = [makeTake('T2', 'stem', 20, 'Vocals'), makeTake('T1', 'take', 10)];
    const plan = planCombine(source, takes, target, NOW_MS);
    expect(plan.fileCopies.map((copy) => [copy.kind, copy.label])).toEqual([
      ['take', 'Recording · from Night bus'],
      ['take', 'Take 2 · from Night bus'],
      ['stem', 'Vocals · from Night bus'],
    ]);
    expect(plan.fileCopies[0]).toMatchObject({ sourceAudioPath: 'fragments/SOURCE/original.m4a', durationMs: 5000 });
  });

  it('merges lyrics, fills missing key but keeps the target tempo, and releases the source', () => {
    const source = makeFragment({ id: 'SOURCE', body: 'Chorus idea', musicalKey: 'A minor', tempoBpm: 120, audioPath: null, kind: 'text' });
    const plan = planCombine(source, [], target, NOW_MS);
    expect(plan.targetPatch).toMatchObject({ musicalKey: 'A minor', tempoBpm: 96, lastTouchedAt: NOW_MS, kind: 'mixed' });
    expect(plan.targetPatch.body).toContain('Chorus idea');
    expect(plan.sourcePatch).toEqual({ state: 'released', releasedAt: NOW_MS });
    expect(plan.fileCopies).toEqual([]);
  });

  it('turns a lyric-only target into a mixed idea when audio arrives', () => {
    const lyricTarget = makeFragment({ id: 'LYRIC', state: 'workbench', audioPath: null, body: 'Words', kind: 'text' });
    const source = makeFragment({ id: 'SOURCE', audioPath: 'fragments/SOURCE/original.m4a' });
    expect(planCombine(source, [], lyricTarget, NOW_MS).targetPatch.kind).toBe('mixed');
  });

  it('refuses to combine an idea with itself or with a released idea', () => {
    expect(() => planCombine(target, [], target, NOW_MS)).toThrow();
    expect(() => planCombine(makeFragment({ state: 'released' }), [], target, NOW_MS)).toThrow();
  });

  it('shortens long labels', () => {
    const source = makeFragment({ id: 'SOURCE', title: 'A'.repeat(80), audioPath: 'fragments/SOURCE/original.m4a' });
    expect(planCombine(source, [], target, NOW_MS).fileCopies[0].label.length).toBeLessThanOrEqual(60);
  });
});

describe('getCombineTargets', () => {
  it('lists Workbench ideas first, then titled sinking ones, never itself or released', () => {
    const source = makeFragment({ id: 'SOURCE', state: 'sinking' });
    const candidates = [
      makeFragment({ id: 'OLD_BENCH', state: 'workbench', lastTouchedAt: 1 }),
      makeFragment({ id: 'NEW_BENCH', state: 'workbench', lastTouchedAt: 5 }),
      makeFragment({ id: 'TITLED', state: 'sinking', title: 'Song', lastTouchedAt: 9 }),
      makeFragment({ id: 'UNTITLED', state: 'sinking', title: null }),
      makeFragment({ id: 'GONE', state: 'released', title: 'Gone' }),
      source,
    ];
    expect(getCombineTargets(source, candidates).map((fragment) => fragment.id)).toEqual(['NEW_BENCH', 'OLD_BENCH', 'TITLED']);
  });
});
