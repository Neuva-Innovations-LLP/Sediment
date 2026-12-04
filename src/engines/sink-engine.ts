/**
 * engines/sink-engine.ts
 *
 * Decides which Sink layer a fragment is in, based only on its age.
 * Pure functions: no React, no database, no clock calls (time is passed in).
 *
 * The Sink replaces folders: ideas drift downward on their own, so there is
 * nothing to organise and nothing piling up in view.
 */

import { SINK_LAYER_UPPER_BOUND_MS } from '@/core/constants';
import type { Fragment, SinkLayer, SinkLayerCounts } from '@/core/types';

/** Layers ordered from the top of the water column to the bottom. */
export const SINK_LAYERS_TOP_DOWN: readonly SinkLayer[] = ['surface', 'shallows', 'deep', 'abyss'];

/**
 * Returns the layer for a fragment created at `createdAt`.
 * @param createdAt epoch ms when the fragment was captured
 * @param nowMs     current time in epoch ms
 */
export function getSinkLayer(createdAt: number, nowMs: number): SinkLayer {
  // Clock skew (e.g. restored backup from a phone with a wrong clock) must not crash: treat as brand new.
  const ageMs = Math.max(0, nowMs - createdAt);
  if (ageMs < SINK_LAYER_UPPER_BOUND_MS.surface) return 'surface';
  if (ageMs < SINK_LAYER_UPPER_BOUND_MS.shallows) return 'shallows';
  if (ageMs < SINK_LAYER_UPPER_BOUND_MS.deep) return 'deep';
  return 'abyss';
}

/**
 * Counts sinking fragments per layer, for the home screen.
 * Workbench and released fragments are not in the Sink, so they are skipped.
 */
export function countFragmentsByLayer(fragments: readonly Fragment[], nowMs: number): SinkLayerCounts {
  const layerCounts: SinkLayerCounts = { surface: 0, shallows: 0, deep: 0, abyss: 0 };
  for (const fragment of fragments) {
    if (fragment.state !== 'sinking') continue;
    layerCounts[getSinkLayer(fragment.createdAt, nowMs)] += 1;
  }
  return layerCounts;
}

/**
 * Only Surface fragments are listed on the home screen; everything deeper is
 * hidden on purpose. Returns them newest first.
 */
export function getVisibleSurfaceFragments(fragments: readonly Fragment[], nowMs: number): Fragment[] {
  return fragments
    .filter((fragment) => fragment.state === 'sinking' && getSinkLayer(fragment.createdAt, nowMs) === 'surface')
    .sort((first, second) => second.createdAt - first.createdAt);
}
