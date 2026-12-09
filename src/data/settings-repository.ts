/**
 * data/settings-repository.ts
 *
 * Typed access to the key/value `settings` table. Values are stored as JSON
 * strings so numbers and booleans round-trip without extra columns.
 */

import type { SQLiteDatabase } from 'expo-sqlite';

import { DEFAULT_TIDE_HOUR, DEFAULT_TIDE_MINUTE } from '@/core/constants';
import { DEFAULT_EQUALIZER, normalizeEqualizer, type EqualizerSettings } from '@/engines/equalizer';

/** Every setting the app stores, with its value type. */
export interface AppSettings {
  /** Hour (0–23) of the daily Tide notification. */
  tideHour: number;
  /** Minute (0–59) of the daily Tide notification. */
  tideMinute: number;
  /** Whether the daily Tide notification is on. */
  isTideEnabled: boolean;
  /**
   * URI of the folder the user picked (null = none). It holds the one backup
   * ZIP, kept current by itself, instead of the share sheet.
   */
  backupFolderUri: string | null;
  /**
   * Subfolder inside the picked folder that holds the backup (null = the
   * picked folder itself). Set when the picked folder already had another
   * phone's backup and the user chose to start a new one beside it (0.1.2).
   */
  backupFolderName: string | null;
  /** Epoch ms the library folder was last brought up to date (null = never). Not used since 0.1.2 (one ZIP, see lastBackupAt). */
  lastFolderSyncAt: number | null;
  /** Epoch ms of the last successful backup (null = never). */
  lastBackupAt: number | null;
  /** Effective date of the legal documents the user agreed to (null = not yet). A newer date asks again. */
  acceptedLegalVersion: string | null;
  /** Epoch ms when they agreed. Kept on the phone only, as the user's own record. */
  acceptedLegalAt: number | null;
  /** Equaliser from Settings, used when saving a new version of a recording. */
  equalizer: EqualizerSettings;
}

/** Values used when a setting has never been saved. */
export const DEFAULT_SETTINGS: AppSettings = {
  tideHour: DEFAULT_TIDE_HOUR,
  tideMinute: DEFAULT_TIDE_MINUTE,
  isTideEnabled: true,
  backupFolderUri: null,
  backupFolderName: null,
  lastFolderSyncAt: null,
  lastBackupAt: null,
  acceptedLegalVersion: null,
  acceptedLegalAt: null,
  equalizer: DEFAULT_EQUALIZER,
};

/** Database key for each setting (snake_case, per conventions). */
const SETTING_KEYS: Record<keyof AppSettings, string> = {
  tideHour: 'tide_hour',
  tideMinute: 'tide_minute',
  isTideEnabled: 'is_tide_enabled',
  backupFolderUri: 'backup_folder_uri',
  backupFolderName: 'backup_folder_name',
  lastFolderSyncAt: 'last_folder_sync_at',
  lastBackupAt: 'last_backup_at',
  acceptedLegalVersion: 'accepted_legal_version',
  acceptedLegalAt: 'accepted_legal_at',
  equalizer: 'equalizer',
};

/** Loads all settings, filling gaps with defaults. Unreadable values fall back to the default too. */
export async function getSettingsAsync(database: SQLiteDatabase): Promise<AppSettings> {
  const rows = await database.getAllAsync<{ key: string; value: string }>('SELECT key, value FROM settings');
  const storedValues = new Map(rows.map((row) => [row.key, row.value]));

  const settings: AppSettings = { ...DEFAULT_SETTINGS };
  for (const settingName of Object.keys(SETTING_KEYS) as (keyof AppSettings)[]) {
    const storedValue = storedValues.get(SETTING_KEYS[settingName]);
    if (storedValue === undefined) continue;
    try {
      (settings as unknown as Record<string, unknown>)[settingName] = JSON.parse(storedValue);
    } catch {
      // A corrupted value must never stop the app from opening; keep the default.
    }
  }
  // Stored JSON of the wrong shape must not reach the audio code.
  settings.equalizer = normalizeEqualizer(settings.equalizer);
  return settings;
}

/** Saves one setting. */
export async function setSettingAsync<SettingName extends keyof AppSettings>(
  database: SQLiteDatabase,
  settingName: SettingName,
  value: AppSettings[SettingName]
): Promise<void> {
  await database.runAsync(
    'INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value',
    [SETTING_KEYS[settingName], JSON.stringify(value)]
  );
}
