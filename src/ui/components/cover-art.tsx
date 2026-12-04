/**
 * ui/components/cover-art.tsx
 *
 * Square artwork for an idea, playlist or station.
 * - If the recording file carries its own cover (artworkUri), that is shown.
 * - Otherwise the generated sediment cover from core/cover-art.ts: waved
 *   layers coloured by the song's key, layered by its tempo, with one line of
 *   the accent colour as the brand mark.
 * An optional short label (e.g. a station name) is set in the bottom-left
 * corner like a record sleeve.
 */

import { useMemo } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Path, Rect } from 'react-native-svg';

import { getCoverDesign } from '@/core/cover-art';
import { COLORS, RADIUS } from '@/ui/theme';

interface CoverArtProps {
  /** Usually the idea or playlist id. */
  seed: string;
  size: number;
  /** Stored key ("A minor"): sets the colours. */
  musicalKey?: string | null;
  /** Sets how many layers there are and how much they ripple. */
  tempoBpm?: number | null;
  /** A cover embedded in the audio file; replaces the generated one. */
  artworkUri?: string | null;
  /** Printed on the sleeve. Keep it to a word or two. */
  label?: string;
  radius?: number;
}

/** Square cover. */
export function CoverArt({ seed, size, musicalKey = null, tempoBpm = null, artworkUri = null, label, radius = RADIUS.sm }: CoverArtProps) {
  const design = useMemo(() => getCoverDesign({ seed, musicalKey, tempoBpm }), [seed, musicalKey, tempoBpm]);
  return (
    <View
      style={[styles.cover, { width: size, height: size, borderRadius: radius }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {artworkUri ? (
        <Image source={{ uri: artworkUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <Svg width={size} height={size} viewBox="0 0 100 100">
          <Rect x={0} y={0} width={100} height={100} fill={design.backgroundColor} />
          {design.layers.map((layer, layerIndex) => (
            <Path key={layerIndex} d={layer.path} fill={layer.color} />
          ))}
          <Path d={design.accentPath} stroke={COLORS.accent} strokeWidth={design.accentStrokeWidth} fill="none" />
        </Svg>
      )}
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
    textShadowColor: 'rgba(0,0,0,0.45)',
    textShadowRadius: 6,
  },
});
