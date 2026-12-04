/**
 * ui/theme.ts
 *
 * Visual tokens for Sediment: deep-water blues with a warm sand accent
 * (the "sediment" settling at the bottom). Every screen and component takes
 * colours, spacing and type sizes from here; no hard-coded hex values elsewhere.
 *
 * Design direction: a studio notebook, not a startup landing page. Small
 * corner radii, hairline dividers instead of floating cards, left-aligned
 * text, monospace for numbers and musical details (like a tape log), and no
 * emoji or decorative icons. The accent colour is kept for the one action
 * that matters on each screen.
 */

import { Platform } from 'react-native';

import type { SinkLayer } from '@/core/types';

/** Colour palette. */
export const COLORS = {
  /** App background: the deepest water. */
  background: '#07131A',
  /** Raised cards and sheets. */
  surface: '#0E2230',
  /** Slightly lighter surface, for pressed states and inputs. */
  surfaceRaised: '#163245',
  /** Hairline borders. */
  border: '#21455C',
  /** Primary text. */
  textPrimary: '#E7F1F5',
  /** Secondary / supporting text. */
  textSecondary: '#8FB0BF',
  /** Muted text and hints. */
  textMuted: '#5D7F8E',
  /** Brand accent: warm sand. Used for primary actions. */
  accent: '#E8C48A',
  /** Text drawn on top of the accent colour. */
  onAccent: '#1A1206',
  /** Recording indicator. */
  recording: '#E86A5A',
  /** Rescue action (keep). */
  rescue: '#7FD1AE',
  /** Release action (let go). */
  release: '#C9877A',
} as const;

/** Background colour of each Sink layer, top (lightest) to bottom (darkest). */
export const SINK_LAYER_COLORS: Record<SinkLayer, string> = {
  surface: '#1C4A63',
  shallows: '#143A50',
  deep: '#0D2A3B',
  abyss: '#081C28',
};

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

/** Corner radii. Kept small on purpose: big rounded cards read as generic. */
export const RADIUS = {
  sm: 4,
  md: 8,
  lg: 12,
  pill: 999,
} as const;

/** Font families. System sans for text; monospace for times, counts, keys and tempos. */
export const FONT_FAMILY = {
  mono: Platform.select({ ios: 'Menlo', default: 'monospace' }),
} as const;

/** Thickness of divider lines. */
export const HAIRLINE_WIDTH = 1;

/** Font sizes. */
export const FONT_SIZE = {
  caption: 12,
  body: 15,
  bodyLarge: 17,
  title: 22,
  display: 32,
} as const;
