/**
 * Tests for data/row-mappers.ts and the pure parts of the fragment repository.
 */

import { DAY_MS, FIRST_SURFACE_DELAY_MS } from '@/core/constants';
import type { Impression } from '@/core/types';
import { buildNewFragment } from '@/data/fragment-repository';
import { MIGRATIONS } from '@/data/migrations';
import {
  buildFragmentUpdate,
  fragmentToRow,
  impressionToRow,
  rowToFragment,
  rowToImpression,
} from '@/data/row-mappers';
import { makeFragment } from '@/test-utils/fragment-factory';

describe('fragment row mapping', () => {
  it('round-trips a fragment through a row', () => {
    const fragment = makeFragment({ isImported: true, body: 'a line', releasedAt: 5 });
    expect(rowToFragment(fragmentToRow(fragment))).toEqual(fragment);
  });

  it('round-trips key and tempo (schema v2)', () => {
    const fragment = makeFragment({ musicalKey: 'A minor', tempoBpm: 92 });
    expect(rowToFragment(fragmentToRow(fragment))).toEqual(fragment);
  });

  it('reads rows from backups made before key and tempo existed', () => {
    const { musical_key: _musicalKey, tempo_bpm: _tempoBpm, ...preV2Row } = fragmentToRow(makeFragment());
    const fragment = rowToFragment(preV2Row);
    expect(fragment.musicalKey).toBeNull();
    expect(fragment.tempoBpm).toBeNull();
  });

  it('stores booleans as 0/1', () => {
    expect(fragmentToRow(makeFragment({ isImported: true })).is_imported).toBe(1);
    expect(fragmentToRow(makeFragment({ isImported: false })).is_imported).toBe(0);
  });
});

describe('impression row mapping', () => {
  it('round-trips an impression', () => {
    const impression: Impression = {
      id: 'impression-1',
      fragmentId: 'fragment-1',
      mode: 'dive',
      shownAt: 10,
      score: 1.5,
      propensity: 0.25,
      decision: 'let_sink',
      decidedAt: 20,
    };
    expect(rowToImpression(impressionToRow(impression))).toEqual(impression);
  });
});

describe('buildFragmentUpdate', () => {
  it('maps camelCase fields to snake_case columns in order', () => {
    expect(buildFragmentUpdate({ state: 'workbench', sinkLevel: 2, releasedAt: null })).toEqual({
      setClause: 'state = ?, sink_level = ?, released_at = ?',
      values: ['workbench', 2, null],
    });
  });

  it('never updates the id and skips undefined fields', () => {
    expect(buildFragmentUpdate({ id: 'x', title: undefined })).toEqual({ setClause: '', values: [] });
  });

  it('converts booleans to 0/1', () => {
    expect(buildFragmentUpdate({ isImported: true }).values).toEqual([1]);
  });
});

describe('buildNewFragment', () => {
  it('fills defaults, an auto title and the first surface time', () => {
    const nowMs = 100 * DAY_MS;
    const fragment = buildNewFragment({ kind: 'text', body: 'city lights' }, nowMs, 'fixed-id');
    expect(fragment).toMatchObject({
      id: 'fixed-id',
      kind: 'text',
      body: 'city lights',
      state: 'sinking',
      createdAt: nowMs,
      nextSurfaceAt: nowMs + FIRST_SURFACE_DELAY_MS,
      surfaceCount: 0,
      sinkLevel: 0,
      isImported: false,
    });
    expect(fragment.title).toMatch(/line · /);
  });
});

describe('migrations', () => {
  it('are numbered 1..n with no gaps', () => {
    MIGRATIONS.forEach((migration, index) => expect(migration.version).toBe(index + 1));
  });
});
