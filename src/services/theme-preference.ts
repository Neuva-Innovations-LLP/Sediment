/**
 * services/theme-preference.ts
 *
 * Stores the chosen colour theme and accent, and the custom accent colours
 * the user saved (those apply nothing, so saving them needs no restart). Uses expo-sqlite's key-value
 * store because it can be read synchronously: ui/theme.ts needs the colours
 * before the first screen is drawn, when styles are created. (This is the one
 * place ui/ reaches into a service: the read happens once, at import time.)
 *
 * Changing the theme restarts the JavaScript side of the app so every
 * stylesheet is rebuilt with the new colours.
 */

import { reloadAppAsync } from 'expo';
import Storage from 'expo-sqlite/kv-store';

import { parseSavedAccents, parseThemePreference, type ThemePreference } from '@/core/themes';

/** Key in the key-value store. */
const THEME_PREFERENCE_KEY = 'sediment.theme';
/** Key for the saved custom accents (a JSON array of "#rrggbb"). */
const SAVED_ACCENTS_KEY = 'sediment.savedAccents';

/** The stored choice, or the default if none is stored or storage can't be read (tests, first launch). */
export function readThemePreferenceSync(): ThemePreference {
  try {
    return parseThemePreference(Storage.getItemSync(THEME_PREFERENCE_KEY));
  } catch {
    return parseThemePreference(null);
  }
}

/** Saves a choice and restarts the app to apply it. */
export async function applyThemePreferenceAsync(preference: ThemePreference): Promise<void> {
  await Storage.setItemAsync(THEME_PREFERENCE_KEY, JSON.stringify(preference));
  await reloadAppAsync('Applying colour theme');
}

/** The custom accent colours saved in Settings, oldest first. Empty if none or unreadable. */
export function readSavedAccentsSync(): string[] {
  try {
    return parseSavedAccents(Storage.getItemSync(SAVED_ACCENTS_KEY));
  } catch {
    return [];
  }
}

/** Stores the saved custom accent colours. */
export async function saveSavedAccentsAsync(savedAccents: readonly string[]): Promise<void> {
  await Storage.setItemAsync(SAVED_ACCENTS_KEY, JSON.stringify(savedAccents));
}
