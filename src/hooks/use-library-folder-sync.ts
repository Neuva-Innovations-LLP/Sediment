/**
 * hooks/use-library-folder-sync.ts
 *
 * Keeps the library folder (if one is picked) up to date while the app runs.
 * Mounted once, under the database provider in the root layout.
 */

import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';

import { startLibraryFolderSync } from '@/services/library-folder-service';

/** Starts the background folder sync for this database. */
export function useLibraryFolderSync(): void {
  const database = useSQLiteContext();
  useEffect(() => startLibraryFolderSync(database), [database]);
}
