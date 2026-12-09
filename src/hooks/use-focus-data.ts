/**
 * hooks/use-focus-data.ts
 *
 * Loads data from the database every time a screen comes into focus, and
 * again whenever the database changes while the screen is in focus (see
 * data/data-changes.ts). Because the database is the source of truth
 * (docs/ARCHITECTURE.md §1), this is how every screen stays up to date, both
 * after edits on other screens and after changes made in the background
 * (a sheet, the music player, an import finishing).
 *
 * Loads never overlap: a change that arrives while one is running asks for
 * one more load after it, however many changes came in. A burst of writes
 * (an import, a sync) is a couple of loads, not one per write.
 */

import { useFocusEffect } from 'expo-router';
import { useCallback, useLayoutEffect, useRef, useState } from 'react';

import { subscribeToDataChanges } from '@/data/data-changes';

/** What the hook returns to a screen. */
export interface FocusData<Value> {
  /** Latest loaded value (null until the first load finishes). */
  data: Value | null;
  /** True during the first load only, so later refreshes don't flash a spinner. */
  isLoading: boolean;
  /** Error from the last load, if it failed. */
  error: Error | null;
  /** Reloads now (e.g. after an action on the same screen). */
  reloadAsync: () => Promise<void>;
}

/**
 * Runs `loadAsync` on focus, on every database change while focused, and
 * whenever `reloadAsync` is called. The promise `reloadAsync` returns settles
 * once data at least as new as the call has loaded.
 * `loadAsync` should be stable (wrap it in useCallback) to avoid reload loops.
 */
export function useFocusData<Value>(loadAsync: () => Promise<Value>): FocusData<Value> {
  const [data, setData] = useState<Value | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  // The newest loader, so a load queued behind a running one uses current inputs.
  const loadAsyncRef = useRef(loadAsync);
  useLayoutEffect(() => {
    loadAsyncRef.current = loadAsync;
  });
  const runningLoadRef = useRef<Promise<void> | null>(null);
  const isReloadWantedRef = useRef(false);

  const reloadAsync = useCallback((): Promise<void> => {
    if (runningLoadRef.current) {
      isReloadWantedRef.current = true;
      return runningLoadRef.current;
    }
    const runningLoad = (async () => {
      try {
        do {
          isReloadWantedRef.current = false;
          try {
            const loadedValue = await loadAsyncRef.current();
            // A newer change came in meanwhile: skip this result, the next load replaces it.
            if (!isReloadWantedRef.current) {
              setData(loadedValue);
              setError(null);
            }
          } catch (caughtError) {
            if (!isReloadWantedRef.current) setError(caughtError instanceof Error ? caughtError : new Error(String(caughtError)));
          }
        } while (isReloadWantedRef.current);
      } finally {
        runningLoadRef.current = null;
        setIsLoading(false);
      }
    })();
    runningLoadRef.current = runningLoad;
    return runningLoad;
    // loadAsync is read through the ref; listing it makes focus effects re-run when the inputs change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loadAsync]);

  useFocusEffect(
    useCallback(() => {
      void reloadAsync();
      return subscribeToDataChanges(() => void reloadAsync());
    }, [reloadAsync])
  );

  return { data, isLoading, error, reloadAsync };
}
