/**
 * hooks/use-focus-data.ts
 *
 * Loads data from the database every time a screen comes into focus.
 * Because the database is the source of truth (docs/ARCHITECTURE.md §1),
 * this is how every screen stays up to date after edits on other screens.
 */

import { useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';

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
 * Runs `loadAsync` on focus and whenever `reloadAsync` is called.
 * `loadAsync` should be stable (wrap it in useCallback) to avoid reload loops.
 */
export function useFocusData<Value>(loadAsync: () => Promise<Value>): FocusData<Value> {
  const [data, setData] = useState<Value | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);
  // Ignore results that arrive after the screen lost focus or a newer load started.
  const latestRequestIdRef = useRef(0);

  const reloadAsync = useCallback(async () => {
    const requestId = ++latestRequestIdRef.current;
    try {
      const loadedValue = await loadAsync();
      if (requestId === latestRequestIdRef.current) {
        setData(loadedValue);
        setError(null);
      }
    } catch (caughtError) {
      if (requestId === latestRequestIdRef.current) {
        setError(caughtError instanceof Error ? caughtError : new Error(String(caughtError)));
      }
    } finally {
      if (requestId === latestRequestIdRef.current) setIsLoading(false);
    }
  }, [loadAsync]);

  useFocusEffect(
    useCallback(() => {
      void reloadAsync();
    }, [reloadAsync])
  );

  return { data, isLoading, error, reloadAsync };
}
