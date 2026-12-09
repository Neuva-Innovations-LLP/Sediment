/**
 * ui/theme.ts
 *
 * Visual tokens for Sediment. Every screen and component takes colours,
 * spacing and type from here; no hard-coded hex values elsewhere.
 * Colours come from the theme chosen in Settings (core/themes.ts).
 *
 * Direction (v2, DEVLOG 017): a dark music player with a warm, physical
 * character, like studio gear rather than a tech product.
 * - Near-black backgrounds with warm greys, never blue-purple.
 * - One signal-orange accent for the primary action on a screen and for
 *   "now playing". No gradients, glows or emoji.
 * - Big, tight, bold titles; small uppercase labels; monospace for times,
 *   tempos and keys, like a tape log.
 * - Artwork is generated (core/cover-art.ts): waved layers of sediment
 *   coloured by the song's key, with one accent line as the brand mark.
 */

import { Platform } from 'react-native';

import { buildThemeColors, THEMES, type ThemeColors, type ThemePreference } from '@/core/themes';
import type { SinkLayer } from '@/core/types';
import { readThemePreferenceSync } from '@/services/theme-preference';

/** The theme chosen in Settings, read once at start-up (changing it restarts the app). */
export const THEME_PREFERENCE: ThemePreference = readThemePreferenceSync();

/** True for light themes (status bar icons go dark). */
export const IS_LIGHT_THEME = THEMES[THEME_PREFERENCE.themeId].isLight;

/** Colour palette of the active theme. See core/themes.ts for what each colour is for. */
export const COLORS: ThemeColors = buildThemeColors(THEME_PREFERENCE);

/** Background colour of each Sink layer, top (lightest) to bottom (darkest). */
export const SINK_LAYER_COLORS: Record<SinkLayer, string> = THEMES[THEME_PREFERENCE.themeId].sinkLayerColors;

/** Display names for each Sink layer. */
export const SINK_LAYER_NAMES: Record<SinkLayer, string> = {
  surface: 'Surface',
  shallows: 'Shallows',
  deep: 'Deep',
  abyss: 'Abyss',
};

/** Spacing scale in density-independent pixels. */
export const SPACING = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  xxl: 48,
} as const;

/** Corner radii. Small: artwork and cards stay crisp. */
export const RADIUS = {
  sm: 4,
  md: 8,
  lg: 14,
  pill: 999,
} as const;

/** Font families. System sans for text; monospace for times, counts, keys and tempos. */
export const FONT_FAMILY = {
  mono: Platform.select({ ios: 'Menlo', default: 'monospace' }),
} as const;

/** Thickness of divider lines. */
export const HAIRLINE_WIDTH = 1;

/**
 * Tallest a multi-line text box grows (lyrics, notes, chord sheets) before it
 * scrolls inside itself, so long text never pushes the rest of the screen
 * (and the keyboard's view of the cursor) out of reach. About 11 lyric lines.
 */
export const TEXT_BOX_MAX_HEIGHT = 330;
/** The same for short multi-line fields, such as a comment. */
export const SMALL_TEXT_BOX_MAX_HEIGHT = 150;

/** Font sizes. */
export const FONT_SIZE = {
  caption: 12,
  body: 15,
  bodyLarge: 17,
  title: 22,
  display: 34,
} as const;

/** Shared text styles for headings, so every screen's titles match. */
export const TYPE = {
  /** Screen title ("Library"). */
  screenTitle: { fontSize: FONT_SIZE.display, fontWeight: '800', letterSpacing: -0.8, color: COLORS.textPrimary },
  /** Section heading ("Playlists"). */
  sectionTitle: { fontSize: 20, fontWeight: '700', letterSpacing: -0.3, color: COLORS.textPrimary },
  /** Small uppercase label above a group. */
  label: { fontSize: 11, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase', color: COLORS.textMuted },
} as const;

/** Height of the bottom tab bar, without the safe-area inset. */
export const TAB_BAR_HEIGHT = 56;
