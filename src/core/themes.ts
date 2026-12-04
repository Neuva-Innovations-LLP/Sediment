/**
 * core/themes.ts
 *
 * The colour themes a user can choose in Settings, and the accent colours
 * offered with them. Pure data and functions: ui/theme.ts builds the app's
 * COLORS from the stored choice when the app starts.
 *
 * - Ember: the original warm dark theme (default).
 * - Paper: light, warm off-white, for daylight and people who prefer it.
 * - Black: pure black backgrounds, for OLED screens and night use.
 * Every theme keeps the same character: warm greys, one accent colour.
 */

import { getReadableTextColor, normalizeHexColor } from './colors';
import type { SinkLayer } from './types';

/** Theme ids, in the order Settings shows them. */
export const THEME_IDS = ['ember', 'paper', 'black'] as const;

/** A theme id. */
export type ThemeId = (typeof THEME_IDS)[number];

/** Display names. */
export const THEME_NAMES: Record<ThemeId, string> = { ember: 'Ember', paper: 'Paper', black: 'Black' };

/** What the user picked. A null accent means the theme's own. */
export interface ThemePreference {
  themeId: ThemeId;
  accentHex: string | null;
}

/** First launch, and whenever the stored choice can't be read. */
export const DEFAULT_THEME_PREFERENCE: ThemePreference = { themeId: 'ember', accentHex: null };

/** Accent swatches offered in Settings (the first is the brand orange). */
export const ACCENT_SWATCHES = [
  { name: 'Signal', hex: '#ff6a2b' },
  { name: 'Amber', hex: '#f2a93b' },
  { name: 'Moss', hex: '#8db570' },
  { name: 'Teal', hex: '#3fb0a3' },
  { name: 'Sky', hex: '#5f9fd8' },
  { name: 'Lilac', hex: '#a98fd6' },
  { name: 'Rose', hex: '#e2697f' },
] as const;

/** Every colour the app uses. */
export interface ThemeColors {
  /** App background. */
  background: string;
  /** Cards, sheets, the mini-player. */
  surface: string;
  /** Inputs, pressed states, chips. */
  surfaceRaised: string;
  /** Hairline borders. */
  border: string;
  textPrimary: string;
  textSecondary: string;
  /** Hints and captions. */
  textMuted: string;
  /** Primary actions and what's playing. */
  accent: string;
  /** Text and icons drawn on the accent. */
  onAccent: string;
  /** Recording indicator. */
  recording: string;
  /** Rescue action (keep). */
  rescue: string;
  /** Release action (let go). */
  release: string;
}

/** A theme: its colours, Sink layer colours, and whether it's light. */
export interface ThemeDefinition {
  isLight: boolean;
  colors: Omit<ThemeColors, 'onAccent'>;
  sinkLayerColors: Record<SinkLayer, string>;
}

/** The three themes. */
export const THEMES: Record<ThemeId, ThemeDefinition> = {
  ember: {
    isLight: false,
    colors: {
      background: '#0F0E0D',
      surface: '#1A1917',
      surfaceRaised: '#262421',
      border: '#2E2B28',
      textPrimary: '#F3EFE7',
      textSecondary: '#ABA59B',
      textMuted: '#716C64',
      accent: '#FF6A2B',
      recording: '#FF453A',
      rescue: '#9CCB8E',
      release: '#D9776A',
    },
    sinkLayerColors: { surface: '#4A3F33', shallows: '#3A3129', deep: '#2A2420', abyss: '#1D1916' },
  },
  paper: {
    isLight: true,
    colors: {
      background: '#F6F2EA',
      surface: '#FFFDF8',
      surfaceRaised: '#EAE4D9',
      border: '#DDD5C7',
      textPrimary: '#1C1915',
      textSecondary: '#5C554B',
      textMuted: '#8A8378',
      accent: '#E2541A',
      recording: '#D93025',
      rescue: '#3F7F3A',
      release: '#B4473A',
    },
    sinkLayerColors: { surface: '#E8DBC8', shallows: '#DCCAB1', deep: '#CDB596', abyss: '#BCA07E' },
  },
  black: {
    isLight: false,
    colors: {
      background: '#000000',
      surface: '#0F0F0E',
      surfaceRaised: '#1B1A19',
      border: '#252422',
      textPrimary: '#F3EFE7',
      textSecondary: '#A39D93',
      textMuted: '#6A655E',
      accent: '#FF6A2B',
      recording: '#FF453A',
      rescue: '#9CCB8E',
      release: '#D9776A',
    },
    sinkLayerColors: { surface: '#3A3229', shallows: '#2B2520', deep: '#1C1916', abyss: '#0F0D0C' },
  },
};

/** The app's colours for a preference: the theme, with the custom accent if one is set. */
export function buildThemeColors(preference: ThemePreference): ThemeColors {
  const theme = THEMES[preference.themeId];
  const accent = normalizeHexColor(preference.accentHex) ?? theme.colors.accent;
  return { ...theme.colors, accent, onAccent: getReadableTextColor(accent) };
}

/** Reads a stored preference (JSON), falling back to the default for anything invalid. */
export function parseThemePreference(storedJson: string | null): ThemePreference {
  if (!storedJson) return DEFAULT_THEME_PREFERENCE;
  try {
    const parsed = JSON.parse(storedJson) as Partial<ThemePreference>;
    const themeId = THEME_IDS.find((candidate) => candidate === parsed.themeId) ?? DEFAULT_THEME_PREFERENCE.themeId;
    return { themeId, accentHex: normalizeHexColor(parsed.accentHex) };
  } catch {
    return DEFAULT_THEME_PREFERENCE;
  }
}

/** True if two preferences give the same colours. */
export function isSameThemePreference(first: ThemePreference, second: ThemePreference): boolean {
  return first.themeId === second.themeId && normalizeHexColor(first.accentHex) === normalizeHexColor(second.accentHex);
}
