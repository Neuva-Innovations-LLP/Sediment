/**
 * ui/theme.ts
 *
 * Visual tokens for Sediment: deep-water blues with a warm sand accent
 * (the "sediment" settling at the bottom). Every screen and component takes
 * colours, spacing and type sizes from here; no hard-coded hex values elsewhere.
 */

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

/** Corner radii. */
export const RADIUS = {
  sm: 8,
  md: 14,
  lg: 22,
  pill: 999,
} as const;

/** Font sizes. */
export const FONT_SIZE = {
  caption: 12,
  body: 15,
  bodyLarge: 17,
  title: 22,
  display: 32,
} as const;
