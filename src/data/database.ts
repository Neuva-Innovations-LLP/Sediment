/**
 * data/database.ts
 *
 * Database entry point: the file name and the provider setup used by the root layout.
 * Screens get the open database with `useSQLiteContext()` from expo-sqlite.
 */

export { migrateDatabaseAsync } from './migrations';

/** SQLite file name inside the app's private storage. */
export const DATABASE_NAME = 'sediment.db';
