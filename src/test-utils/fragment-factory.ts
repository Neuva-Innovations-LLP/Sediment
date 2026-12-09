/**
 * test-utils/fragment-factory.ts
 *
 * Builds Fragment objects for tests with sensible defaults, so each test only
 * states the fields it cares about. Test-only; never imported by app code.
 */

import { getInitialNextSurfaceAt } from '@/engines/resurface-engine';
import type { Fragment } from '@/core/types';

let fragmentCounter = 0;

/** Creates a test fragment. `createdAt` defaults to 0 (the epoch). */
export function makeFragment(overrides: Partial<Fragment> = {}): Fragment {
  fragmentCounter += 1;
  const createdAt = overrides.createdAt ?? 0;
  return {
    id: `fragment-${fragmentCounter}`,
    kind: 'audio',
    title: null,
    body: null,
    audioPath: 'fragments/test/original.m4a',
    durationMs: 15000,
    state: 'sinking',
    createdAt,
    lastTouchedAt: createdAt,
    lastSurfacedAt: null,
    nextSurfaceAt: getInitialNextSurfaceAt(createdAt),
    surfaceCount: 0,
    sinkLevel: 0,
    releasedAt: null,
    isImported: false,
    musicalKey: null,
    tempoBpm: null,
    artist: null,
    album: null,
    releaseYear: null,
    genre: null,
    composer: null,
    albumArtist: null,
    comment: null,
    syncedLyrics: null,
    ...overrides,
  };
}
