/**
 * engines/playlist-order.ts
 *
 * Turns stored playlist items into something playable, and reorders them.
 * Pure, so it's unit-tested.
 *
 * A playlist item points at an idea and optionally one of its takes:
 * - takeId null  → the idea's main recording,
 * - takeId set   → that take, stem or video.
 * Items whose target has gone (deleted, released, or a main recording that
 * was never made) are skipped rather than shown as broken rows.
 */

import type { Fragment, PlaylistItem, Take } from '@/core/types';

/** One playable row in a playlist. */
export interface PlaylistEntry {
  itemId: string;
  fragmentId: string;
  /** The idea's title, or "Untitled idea". */
  title: string;
  /** The take's name, or null for the main recording. */
  detail: string | null;
  /** Relative file path as stored. */
  mediaPath: string;
  isVideo: boolean;
  durationMs: number | null;
}

/** Playlist items in order, resolved to files. Missing targets are dropped. */
export function resolvePlaylistEntries(
  items: readonly PlaylistItem[],
  fragmentsById: ReadonlyMap<string, Fragment>,
  takesById: ReadonlyMap<string, Take>
): PlaylistEntry[] {
  const entries: PlaylistEntry[] = [];
  for (const item of [...items].sort((first, second) => first.position - second.position)) {
    const fragment = fragmentsById.get(item.fragmentId);
    if (!fragment || fragment.state === 'released') continue;
    const title = fragment.title ?? 'Untitled idea';

    if (item.takeId === null) {
      if (!fragment.audioPath) continue;
      entries.push({
        itemId: item.id,
        fragmentId: fragment.id,
        title,
        detail: null,
        mediaPath: fragment.audioPath,
        isVideo: false,
        durationMs: fragment.durationMs,
      });
      continue;
    }

    const take = takesById.get(item.takeId);
    if (!take) continue;
    entries.push({
      itemId: item.id,
      fragmentId: fragment.id,
      title,
      detail: take.label ?? (take.kind === 'video' ? 'Video' : take.kind === 'stem' ? 'Stem' : 'Take'),
      mediaPath: take.audioPath,
      isVideo: take.kind === 'video',
      durationMs: take.durationMs,
    });
  }
  return entries;
}

/**
 * Moves one item up or down and returns the item ids in their new order.
 * Moving past either end leaves the order unchanged.
 */
export function moveItemInOrder(itemIds: readonly string[], itemId: string, direction: -1 | 1): string[] {
  const reorderedIds = [...itemIds];
  const fromIndex = reorderedIds.indexOf(itemId);
  const toIndex = fromIndex + direction;
  if (fromIndex < 0 || toIndex < 0 || toIndex >= reorderedIds.length) return reorderedIds;
  [reorderedIds[fromIndex], reorderedIds[toIndex]] = [reorderedIds[toIndex], reorderedIds[fromIndex]];
  return reorderedIds;
}

/** Index of the next entry to play, or null at the end of the playlist. */
export function getNextEntryIndex(currentIndex: number, entryCount: number, isLooping: boolean): number | null {
  if (currentIndex + 1 < entryCount) return currentIndex + 1;
  return isLooping && entryCount > 0 ? 0 : null;
}

/** Something already in the app that can be added to a playlist. */
export interface AddableRecording {
  /** Unique in the list: the idea id, or "<ideaId>:<takeId>". */
  key: string;
  fragmentId: string;
  /** Null for the idea's main recording. */
  takeId: string | null;
  /** The idea's title, or "Untitled idea". */
  title: string;
  /** The take's name ("Take 2" when it has none), or null for the main recording. */
  detail: string | null;
  isVideo: boolean;
  /** True for ideas with a title: they are the Library's songs. */
  isSong: boolean;
  durationMs: number | null;
  musicalKey: string | null;
  tempoBpm: number | null;
}

/**
 * Every recording, take, stem and video in the app, for "Add songs" in a
 * playlist: songs (titled ideas) A to Z first, then untitled recordings
 * newest first, each idea followed by its takes in the order they were made.
 * Released ideas and ideas without any audio are left out.
 */
export function buildAddableRecordings(fragments: readonly Fragment[], takes: readonly Take[]): AddableRecording[] {
  const takesByFragmentId = new Map<string, Take[]>();
  for (const take of [...takes].sort((first, second) => first.createdAt - second.createdAt)) {
    const fragmentTakes = takesByFragmentId.get(take.fragmentId) ?? [];
    fragmentTakes.push(take);
    takesByFragmentId.set(take.fragmentId, fragmentTakes);
  }
  const hasTitle = (fragment: Fragment) => fragment.title !== null && fragment.title.trim() !== '';
  const ordered = fragments
    .filter((fragment) => fragment.state !== 'released' && (fragment.audioPath !== null || takesByFragmentId.has(fragment.id)))
    .sort((first, second) => {
      if (hasTitle(first) !== hasTitle(second)) return hasTitle(first) ? -1 : 1;
      if (hasTitle(first)) return (first.title ?? '').localeCompare(second.title ?? '', undefined, { sensitivity: 'base' });
      return second.createdAt - first.createdAt;
    });

  const recordings: AddableRecording[] = [];
  for (const fragment of ordered) {
    const shared = {
      fragmentId: fragment.id,
      title: hasTitle(fragment) ? (fragment.title as string) : 'Untitled idea',
      isSong: hasTitle(fragment),
      musicalKey: fragment.musicalKey,
      tempoBpm: fragment.tempoBpm,
    };
    if (fragment.audioPath) {
      recordings.push({ ...shared, key: fragment.id, takeId: null, detail: null, isVideo: false, durationMs: fragment.durationMs });
    }
    let takeNumber = 1;
    for (const take of takesByFragmentId.get(fragment.id) ?? []) {
      if (take.kind === 'take') takeNumber += 1;
      recordings.push({
        ...shared,
        key: `${fragment.id}:${take.id}`,
        takeId: take.id,
        detail: take.label ?? (take.kind === 'video' ? 'Video' : take.kind === 'stem' ? 'Stem' : `Take ${takeNumber}`),
        isVideo: take.kind === 'video',
        durationMs: take.durationMs,
      });
    }
  }
  return recordings;
}
