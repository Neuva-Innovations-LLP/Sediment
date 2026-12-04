/**
 * engines/listen-queue.ts
 *
 * Builds the play queue for the Listen screen (Sediment as a music player).
 * Pure: no database, no audio, so it is unit-tested.
 *
 * Three sources, chosen so listening doesn't undo the Sink's point (old ideas
 * stay out of sight until they resurface):
 * - 'workbench' : ideas being worked on, every recording (main, then takes).
 * - 'recent'    : the last three days of captures (the Surface).
 * - 'shuffle'   : random ideas from the whole Sink, one recording each. Like a
 *                 radio: the user hears old ideas one at a time but never sees
 *                 the full list, so the Sink keeps its surprises.
 */

import { SINK_LAYER_UPPER_BOUND_MS } from '@/core/constants';
import type { RandomSource } from '@/core/random';
import type { Fragment, Take } from '@/core/types';

/** Where a Listen queue comes from. */
export type ListenSource = 'workbench' | 'recent' | 'shuffle';

/** Shuffle plays at most this many ideas before the user has to start it again. */
export const SHUFFLE_QUEUE_SIZE = 30;

/** One playable item in the queue. */
export interface ListenTrack {
  /** Unique within the queue: fragment id, or take id for takes. */
  trackId: string;
  fragment: Fragment;
  audioPath: string;
  durationMs: number | null;
  /** Null for the idea's main recording; the take's label or "Take n" otherwise. */
  takeName: string | null;
}

/** An idea's recordings as tracks: main recording first, then takes oldest first. */
function getTracksForFragment(fragment: Fragment, takesByFragmentId: Map<string, Take[]>): ListenTrack[] {
  const tracks: ListenTrack[] = [];
  if (fragment.audioPath) {
    tracks.push({ trackId: fragment.id, fragment, audioPath: fragment.audioPath, durationMs: fragment.durationMs, takeName: null });
  }
  const takes = takesByFragmentId.get(fragment.id) ?? [];
  takes.forEach((take, takeIndex) => {
    tracks.push({
      trackId: take.id,
      fragment,
      audioPath: take.audioPath,
      durationMs: take.durationMs,
      takeName: take.label ?? `Take ${takeIndex + 2}`,
    });
  });
  return tracks;
}

/** Groups full takes (not stems or videos) by their idea, keeping each group oldest first. */
function groupTakesByFragment(takes: readonly Take[]): Map<string, Take[]> {
  const takesByFragmentId = new Map<string, Take[]>();
  const fullTakes = takes.filter((take) => take.kind === 'take');
  for (const take of [...fullTakes].sort((first, second) => first.createdAt - second.createdAt)) {
    const group = takesByFragmentId.get(take.fragmentId) ?? [];
    group.push(take);
    takesByFragmentId.set(take.fragmentId, group);
  }
  return takesByFragmentId;
}

/** Fisher–Yates shuffle with an injectable random source (seeded in tests). */
function shuffle<Item>(items: readonly Item[], random: RandomSource): Item[] {
  const shuffledItems = [...items];
  for (let index = shuffledItems.length - 1; index > 0; index -= 1) {
    const swapIndex = Math.floor(random() * (index + 1));
    [shuffledItems[index], shuffledItems[swapIndex]] = [shuffledItems[swapIndex], shuffledItems[index]];
  }
  return shuffledItems;
}

/**
 * Builds the queue for a source.
 * Released ideas never play. Ideas without any recording are skipped.
 */
export function buildListenQueue(
  source: ListenSource,
  fragments: readonly Fragment[],
  takes: readonly Take[],
  nowMs: number,
  random: RandomSource
): ListenTrack[] {
  const takesByFragmentId = groupTakesByFragment(takes);

  switch (source) {
    case 'workbench':
      return fragments
        .filter((fragment) => fragment.state === 'workbench')
        .sort((first, second) => second.lastTouchedAt - first.lastTouchedAt)
        .flatMap((fragment) => getTracksForFragment(fragment, takesByFragmentId));

    case 'recent':
      return fragments
        .filter((fragment) => fragment.state === 'sinking' && nowMs - fragment.createdAt < SINK_LAYER_UPPER_BOUND_MS.surface)
        .sort((first, second) => second.createdAt - first.createdAt)
        .flatMap((fragment) => getTracksForFragment(fragment, takesByFragmentId));

    case 'shuffle': {
      const sinkingWithAudio = fragments.filter((fragment) => fragment.state === 'sinking' && fragment.audioPath !== null);
      // One track per idea (its main recording) keeps the radio varied.
      return shuffle(sinkingWithAudio, random)
        .slice(0, SHUFFLE_QUEUE_SIZE)
        .map((fragment) => getTracksForFragment(fragment, new Map())[0]);
    }
  }
}
