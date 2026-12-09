/**
 * hooks/use-automatic-backup.ts
 *
 * Keeps the backup ZIP in the chosen folder current while the app runs
 * (services/backup-service.ts, startAutomaticBackup). Mounted once, under
 * the database provider in the root layout.
 */

import { useSQLiteContext } from 'expo-sqlite';
import { useEffect } from 'react';

import { startAutomaticBackup } from '@/services/backup-service';

/** Starts the automatic folder backup for this database. */
export function useAutomaticBackup(): void {
  const database = useSQLiteContext();
  useEffect(() => startAutomaticBackup(database), [database]);
}
