/**
 * hooks/use-fragment-videos.ts
 *
 * The videos attached to one idea, kept up to date while the screen is open
 * (a video added or deleted on the idea page shows straight away). Used by
 * Now Playing to play a song's video behind the controls.
 */

import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useState } from 'react';

import type { Take } from '@/core/types';
import { subscribeToDataChanges } from '@/data/data-changes';
import { getTakesForFragmentAsync } from '@/data/take-repository';

/** Videos of `fragmentId`, oldest first; empty while loading or when there are none. */
export function useFragmentVideos(fragmentId: string | null | undefined): Take[] {
  const database = useSQLiteContext();
  const [loaded, setLoaded] = useState<{ fragmentId: string; videos: Take[] } | null>(null);

  useEffect(() => {
    if (!fragmentId) return;
    let isCurrent = true;
    const loadAsync = async () => {
      try {
        const takes = await getTakesForFragmentAsync(database, fragmentId);
        if (isCurrent) setLoaded({ fragmentId, videos: takes.filter((take) => take.kind === 'video') });
      } catch (caughtError) {
        console.warn('[videos] loading failed:', caughtError);
      }
    };
    void loadAsync();
    const unsubscribe = subscribeToDataChanges((changedTables) => {
      if (changedTables.has('takes')) void loadAsync();
    });
    return () => {
      isCurrent = false;
      unsubscribe();
    };
  }, [database, fragmentId]);

  return loaded && loaded.fragmentId === fragmentId ? loaded.videos : [];
}
