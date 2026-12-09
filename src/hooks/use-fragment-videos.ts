/**
 * hooks/use-fragment-videos.ts
 *
 * The videos and stems attached to one idea, kept up to date while the
 * screen is open (one added or deleted on the idea page shows straight away).
 * Used by Now Playing to play a song's video behind the controls and to show
 * its stem buttons.
 */

import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useMemo, useState } from 'react';

import type { Take } from '@/core/types';
import { subscribeToDataChanges } from '@/data/data-changes';
import { getTakesForFragmentAsync } from '@/data/take-repository';

const NO_TAKES: Take[] = [];

/** Takes, stems and videos of `fragmentId`, oldest first; empty while loading. */
function useFragmentTakes(fragmentId: string | null | undefined): Take[] {
  const database = useSQLiteContext();
  const [loaded, setLoaded] = useState<{ fragmentId: string; takes: Take[] } | null>(null);

  useEffect(() => {
    if (!fragmentId) return;
    let isCurrent = true;
    const loadAsync = async () => {
      try {
        const takes = await getTakesForFragmentAsync(database, fragmentId);
        if (isCurrent) setLoaded({ fragmentId, takes });
      } catch (caughtError) {
        console.warn('[takes] loading failed:', caughtError);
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

  return loaded && loaded.fragmentId === fragmentId ? loaded.takes : NO_TAKES;
}

/** Videos of `fragmentId`, oldest first; empty while loading or when there are none. */
export function useFragmentVideos(fragmentId: string | null | undefined): Take[] {
  const takes = useFragmentTakes(fragmentId);
  return useMemo(() => takes.filter((take) => take.kind === 'video'), [takes]);
}

/** Stems of `fragmentId` (vocals, instrumental…), oldest first; empty while loading or when there are none. */
export function useFragmentStems(fragmentId: string | null | undefined): Take[] {
  const takes = useFragmentTakes(fragmentId);
  return useMemo(() => takes.filter((take) => take.kind === 'stem'), [takes]);
}
