/**
 * data/data-changes.ts
 *
 * Tells the app when anything in the database changed, so open screens and
 * the music player refresh at once instead of only when the user returns to
 * them.
 *
 * Built on SQLite's update hook (expo-sqlite's addDatabaseChangeListener,
 * enabled with `enableChangeListener` in app/_layout.tsx). One native
 * subscription is shared by every listener, and a burst of writes (a
 * transaction, a reorder) is delivered as one notification after it settles.
 */

import { addDatabaseChangeListener, type DatabaseChangeEvent } from 'expo-sqlite';

/** Writes closer together than this are delivered as one change. */
export const DATA_CHANGE_SETTLE_MS = 120;

/** Called with the tables that changed since the last notification. */
export type DataChangeListener = (changedTables: ReadonlySet<string>) => void;

const listeners = new Set<DataChangeListener>();
let nativeSubscription: { remove: () => void } | null = null;
let pendingTables = new Set<string>();
let settleTimer: ReturnType<typeof setTimeout> | null = null;

/** Sends the collected tables to every listener. */
function flush(): void {
  settleTimer = null;
  const changedTables = pendingTables;
  pendingTables = new Set();
  for (const listener of [...listeners]) {
    try {
      listener(changedTables);
    } catch (caughtError) {
      console.warn('[data-changes] a listener failed:', caughtError);
    }
  }
}

/** Collects one native change event. */
function handleNativeChange(event: DatabaseChangeEvent): void {
  pendingTables.add(event.tableName);
  if (settleTimer === null) settleTimer = setTimeout(flush, DATA_CHANGE_SETTLE_MS);
}

/**
 * Calls `listener` after the database changes. Returns the unsubscribe
 * function. Safe to call when change events are unavailable (tests, web):
 * the listener is then simply never called.
 */
export function subscribeToDataChanges(listener: DataChangeListener): () => void {
  listeners.add(listener);
  if (!nativeSubscription) {
    try {
      nativeSubscription = addDatabaseChangeListener(handleNativeChange);
    } catch (caughtError) {
      console.warn('[data-changes] change events are unavailable:', caughtError);
    }
  }
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && nativeSubscription) {
      nativeSubscription.remove();
      nativeSubscription = null;
    }
  };
}
