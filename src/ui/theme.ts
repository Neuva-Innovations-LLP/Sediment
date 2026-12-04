/**
 * ui/theme.ts
 *
 * Visual tokens for Sediment. Every screen and component takes colours,
 * spacing and type from here; no hard-coded hex values elsewhere.
 *
 * Direction (v2, DEVLOG 017): a dark music player with a warm, physical
 * character, like studio gear rather than a tech product.
 * - Near-black backgrounds with warm greys, never blue-purple.
 * - One signal-orange accent for the primary action on a screen and for
 *   "now playing". No gradients, glows or emoji.
 * - Big, tight, bold titles; small uppercase labels; monospace for times,
 *   tempos and keys, like a tape log.
 * - Artwork is generated from layered bands of earth colours (the sediment),
 *   so every idea and playlist has a recognisable cover without images.
 */

import { Platform } from 'react-native';

import type { SinkLayer } from '@/core/types';

/** Colour palette. */
export const COLORS = {
  /** App background. */
  background: '#0F0E0D',
  /** Cards, sheets, the mini-player. */
  surface: '#1A1917',
  /** Inputs, pressed states, chips. */
  surfaceRaised: '#262421',
  /** Hairline borders. */
  border: '#2E2B28',
  /** Primary text: warm white. */
  textPrimary: '#F3EFE7',
  /** Secondary text. */
  textSecondary: '#ABA59B',
  /** Hints and captions. */
  textMuted: '#716C64',
  /** Signal orange: primary actions and what's playing. */
  accent: '#FF6A2B',
  /** Text and icons drawn on the accent. */
  onAccent: '#170A03',
  /** Recording indicator. */
  recording: '#FF453A',
  /** Rescue action (keep). */
  rescue: '#9CCB8E',
  /** Release action (let go). */
  release: '#D9776A',
} as const;

/** Background colour of each Sink layer, top (lightest) to bottom (darkest). */
export const SINK_LAYER_COLORS: Record<SinkLayer, string> = {
  surface: '#4A3F33',
  shallows: '#3A3129',
  deep: '#2A2420',
  abyss: '#1D1916',
};

/** Display names for each Sink layer. */
export const SINK_LAYER_NAMES: Record<SinkLayer, string> = {
  surface: 'Surface',
  shallows: 'Shallows',
  deep: 'Deep',
  abyss: 'Abyss',
};

/** Earth tones that generated cover art is drawn from. */
export const COVER_PALETTE = ['#C9773F', '#8E4A32', '#D8B07A', '#5E6B52', '#3F4A55', '#B8A48C', '#6F3B2E', '#9AA38F', '#2F2A26', '#E3D3B5'] as const;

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
