/**
 * ui/components/cover-art.tsx
 *
 * Square artwork for an idea, playlist or station.
 * - If the recording file carries its own cover (artworkUri), that is shown.
 * - Otherwise the generated sediment cover from core/cover-art.ts: waved
 *   layers coloured by the song's key, layered by its tempo, with one line of
 *   the accent colour as the brand mark; or the style chosen in Settings:
 *   "rings" around an off-centre drop, "bars" (a waveform) or "blocks" (a
 *   geometric tile grid), each with one shape in the accent colour.
 * An optional short label (e.g. a station name) is set in the bottom-left
 * corner like a record sleeve.
 *
 * Memoised: its props are plain values, so screens that redraw often (Now
 * Playing follows the position) don't redraw the SVG each time.
 */

import { memo, useMemo } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import { getBarsCoverDesign, getBlocksCoverDesign, getCoverDesign, getRingsCoverDesign, type CoverShape, type ShapesCoverDesign } from '@/core/cover-art';
import type { CoverStyle } from '@/core/themes';
import { COLORS, RADIUS, THEME_PREFERENCE } from '@/ui/theme';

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
  /** Overrides the style chosen in Settings (the Appearance preview uses this). */
  coverStyle?: CoverStyle;
}

/** Square cover. */
export const CoverArt = memo(function CoverArt({
  seed,
  size,
  musicalKey = null,
  tempoBpm = null,
  artworkUri = null,
  label,
  radius = RADIUS.sm,
  coverStyle = THEME_PREFERENCE.coverStyle,
}: CoverArtProps) {
  return (
    <View
      style={[styles.cover, { width: size, height: size, borderRadius: radius }]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      {artworkUri ? (
        <Image source={{ uri: artworkUri }} style={StyleSheet.absoluteFill} resizeMode="cover" />
      ) : (
        <GeneratedCover seed={seed} size={size} musicalKey={musicalKey} tempoBpm={tempoBpm} coverStyle={coverStyle} />
      )}
      {label && (
        <Text style={[styles.label, { fontSize: Math.max(11, size * 0.11) }]} numberOfLines={2}>
          {label}
        </Text>
      )}
    </View>
  );
});

/** The drawn cover, in the chosen style. */
function GeneratedCover({ seed, size, musicalKey, tempoBpm, coverStyle }: { seed: string; size: number; musicalKey: string | null; tempoBpm: number | null; coverStyle: CoverStyle }) {
  const layersDesign = useMemo(() => (coverStyle === 'layers' ? getCoverDesign({ seed, musicalKey, tempoBpm }) : null), [coverStyle, seed, musicalKey, tempoBpm]);
  const ringsDesign = useMemo(() => (coverStyle === 'rings' ? getRingsCoverDesign({ seed, musicalKey, tempoBpm }) : null), [coverStyle, seed, musicalKey, tempoBpm]);
  const shapesDesign = useMemo((): ShapesCoverDesign | null => {
    if (coverStyle === 'bars') return getBarsCoverDesign({ seed, musicalKey, tempoBpm });
    if (coverStyle === 'blocks') return getBlocksCoverDesign({ seed, musicalKey, tempoBpm });
    return null;
  }, [coverStyle, seed, musicalKey, tempoBpm]);
  return (
    <Svg width={size} height={size} viewBox="0 0 100 100">
      {layersDesign && (
        <>
          <Rect x={0} y={0} width={100} height={100} fill={layersDesign.backgroundColor} />
          {layersDesign.layers.map((layer, layerIndex) => (
            <Path key={layerIndex} d={layer.path} fill={layer.color} />
          ))}
          <Path d={layersDesign.accentPath} stroke={COLORS.accent} strokeWidth={layersDesign.accentStrokeWidth} fill="none" />
        </>
      )}
      {ringsDesign && (
        <>
          <Rect x={0} y={0} width={100} height={100} fill={ringsDesign.backgroundColor} />
          {ringsDesign.rings.map((ring, ringIndex) => (
            <Circle key={ringIndex} cx={ringsDesign.centerX} cy={ringsDesign.centerY} r={ring.radius} fill={ring.color} />
          ))}
          <Circle
            cx={ringsDesign.centerX}
            cy={ringsDesign.centerY}
            r={ringsDesign.accentRadius}
            stroke={COLORS.accent}
            strokeWidth={ringsDesign.accentStrokeWidth}
            fill="none"
          />
        </>
      )}
      {shapesDesign && (
        <>
          <Rect x={0} y={0} width={100} height={100} fill={shapesDesign.backgroundColor} />
          {shapesDesign.shapes.map((shape, shapeIndex) => (
            <ShapeView key={shapeIndex} shape={shape} color={shapeIndex === shapesDesign.accentIndex ? COLORS.accent : shape.color} />
          ))}
        </>
      )}
    </Svg>
  );
}

/** One shape of a "bars" or "blocks" cover. */
function ShapeView({ shape, color }: { shape: CoverShape; color: string }) {
  if (shape.kind === 'rect') {
    return <Rect x={shape.x} y={shape.y} width={shape.width} height={shape.height} rx={shape.cornerRadius} fill={color} />;
  }
  if (shape.kind === 'circle') return <Circle cx={shape.cx} cy={shape.cy} r={shape.r} fill={color} />;
  return <Path d={shape.d} fill={color} />;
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
