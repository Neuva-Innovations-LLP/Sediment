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
 * - Midnight: deep blue-grey, cooler, with a sky-blue accent.
 * - Forest: dark green-grey, with a moss accent.
 * - Plum: dark wine, with a rose accent.
 * Every theme keeps the same character: muted greys, one accent colour.
 *
 * The preference also holds the cover style (core/cover-art.ts), because it
 * is applied the same way: read at start-up, changed with a restart.
 */

import { getReadableTextColor, normalizeHexColor } from './colors';
import type { SinkLayer } from './types';

/** Theme ids, in the order Settings shows them. */
export const THEME_IDS = ['ember', 'paper', 'black', 'midnight', 'forest', 'plum'] as const;

/** A theme id. */
export type ThemeId = (typeof THEME_IDS)[number];

/** Display names. */
export const THEME_NAMES: Record<ThemeId, string> = {
  ember: 'Ember',
  paper: 'Paper',
  black: 'Black',
  midnight: 'Midnight',
  forest: 'Forest',
  plum: 'Plum',
};

/** How generated covers are drawn: waved layers of sediment, rings like ripples from a drop, a waveform of bars, or geometric blocks. */
export const COVER_STYLES = ['layers', 'rings', 'bars', 'blocks'] as const;

/** A cover style id. */
export type CoverStyle = (typeof COVER_STYLES)[number];

/** Display names. */
export const COVER_STYLE_NAMES: Record<CoverStyle, string> = { layers: 'Layers', rings: 'Rings', bars: 'Bars', blocks: 'Blocks' };

/** What the user picked. A null accent means the theme's own. */
export interface ThemePreference {
  themeId: ThemeId;
  accentHex: string | null;
  coverStyle: CoverStyle;
}

/** First launch, and whenever the stored choice can't be read. */
export const DEFAULT_THEME_PREFERENCE: ThemePreference = { themeId: 'ember', accentHex: null, coverStyle: 'layers' };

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

/** Most custom accent colours kept in Settings; saving one more drops the oldest. */
export const SAVED_ACCENTS_MAX = 12;

/** True if `hex` is one of the offered swatches (any case, 3 or 6 digits). */
export function isPresetAccent(hex: string | null): boolean {
  const normalizedHex = normalizeHexColor(hex);
  return normalizedHex !== null && ACCENT_SWATCHES.some((swatch) => swatch.hex === normalizedHex);
}

/** Reads the stored list of custom accents (JSON array), dropping anything that isn't a colour. */
export function parseSavedAccents(storedJson: string | null): string[] {
  if (!storedJson) return [];
  try {
    const parsed: unknown = JSON.parse(storedJson);
    if (!Array.isArray(parsed)) return [];
    return parsed.reduce<string[]>((accents, item) => addSavedAccent(accents, typeof item === 'string' ? item : null), []);
  } catch {
    return [];
  }
}

/**
 * The list with `hex` added at the end (newest last). Offered swatches,
 * duplicates and invalid colours are left out; past SAVED_ACCENTS_MAX the
 * oldest goes. Returns the same array when nothing changes.
 */
export function addSavedAccent(savedAccents: readonly string[], hex: string | null): string[] {
  const normalizedHex = normalizeHexColor(hex);
  if (!normalizedHex || isPresetAccent(normalizedHex) || savedAccents.includes(normalizedHex)) return savedAccents as string[];
  return [...savedAccents, normalizedHex].slice(-SAVED_ACCENTS_MAX);
}

/** The list without `hex`. */
export function removeSavedAccent(savedAccents: readonly string[], hex: string): string[] {
  const normalizedHex = normalizeHexColor(hex);
  return savedAccents.filter((savedHex) => savedHex !== normalizedHex);
}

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

/** Every theme. */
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
  midnight: {
    isLight: false,
    colors: {
      background: '#0B1016',
      surface: '#131A22',
      surfaceRaised: '#1C2530',
      border: '#26313D',
      textPrimary: '#E8EEF4',
      textSecondary: '#A0ACB8',
      textMuted: '#66727E',
      accent: '#5F9FD8',
      recording: '#FF5A4F',
      rescue: '#8FCB9B',
      release: '#E07A6E',
    },
    sinkLayerColors: { surface: '#2A3A4C', shallows: '#203041', deep: '#172433', abyss: '#0F1924' },
  },
  forest: {
    isLight: false,
    colors: {
      background: '#0E120E',
      surface: '#161C16',
      surfaceRaised: '#20281F',
      border: '#2A3329',
      textPrimary: '#EEF0E6',
      textSecondary: '#A6AD9C',
      textMuted: '#6D7566',
      accent: '#8DB570',
      recording: '#FF5347',
      rescue: '#A9D18E',
      release: '#D9806A',
    },
    sinkLayerColors: { surface: '#39432F', shallows: '#2C3526', deep: '#21281D', abyss: '#161B14' },
  },
  plum: {
    isLight: false,
    colors: {
      background: '#120D12',
      surface: '#1C151C',
      surfaceRaised: '#281F28',
      border: '#332833',
      textPrimary: '#F3ECF2',
      textSecondary: '#B0A3AE',
      textMuted: '#7A6D78',
      accent: '#E2697F',
      recording: '#FF4F5E',
      rescue: '#9CCB8E',
      release: '#E08A7A',
    },
    sinkLayerColors: { surface: '#45313F', shallows: '#372733', deep: '#291E27', abyss: '#1C141B' },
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
    const coverStyle = COVER_STYLES.find((candidate) => candidate === parsed.coverStyle) ?? DEFAULT_THEME_PREFERENCE.coverStyle;
    return { themeId, accentHex: normalizeHexColor(parsed.accentHex), coverStyle };
  } catch {
    return DEFAULT_THEME_PREFERENCE;
  }
}

/** True if two preferences look the same (theme, accent and cover style). */
export function isSameThemePreference(first: ThemePreference, second: ThemePreference): boolean {
  return (
    first.themeId === second.themeId &&
    normalizeHexColor(first.accentHex) === normalizeHexColor(second.accentHex) &&
    first.coverStyle === second.coverStyle
  );
}
