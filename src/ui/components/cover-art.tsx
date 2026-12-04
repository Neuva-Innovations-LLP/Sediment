/**
 * ui/components/cover-art.tsx
 *
 * Square generated artwork for an idea, playlist or station: layered bands of
 * earth colours from core/cover-art.ts. An optional short label (e.g. a
 * station name) is set in the bottom-left corner like a record sleeve.
 */

import { StyleSheet, Text, View } from 'react-native';

import { getCoverBands } from '@/core/cover-art';
import { COLORS, COVER_PALETTE, RADIUS } from '@/ui/theme';

interface CoverArtProps {
  /** Usually the idea or playlist id. */
  seed: string;
  size: number;
  /** Printed on the sleeve. Keep it to a word or two. */
  label?: string;
  radius?: number;
}

/** Generated square cover. */
export function CoverArt({ seed, size, label, radius = RADIUS.sm }: CoverArtProps) {
  const bands = getCoverBands(seed, COVER_PALETTE.length);
  return (
    <View style={[styles.cover, { width: size, height: size, borderRadius: radius }]} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {bands.map((band, bandIndex) => (
        <View key={bandIndex} style={{ flex: band.heightRatio, backgroundColor: COVER_PALETTE[band.colorIndex] }} />
      ))}
      {label && (
        <Text style={[styles.label, { fontSize: Math.max(11, size * 0.11) }]} numberOfLines={2}>
          {label}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  cover: { overflow: 'hidden', backgroundColor: COLORS.surfaceRaised },
  label: {
    position: 'absolute',
    left: '9%',
    right: '9%',
    bottom: '8%',
    color: '#FFFFFF',
    fontWeight: '800',
    letterSpacing: -0.3,
    textShadowColor: 'rgba(0,0,0,0.35)',
    textShadowRadius: 6,
  },
});
