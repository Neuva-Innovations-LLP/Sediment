/**
 * ui/components/sink-column.tsx
 *
 * The home-screen water column: four bands (Surface → Abyss) showing how many
 * ideas have settled at each depth, with slowly sinking particles so the user
 * can *feel* the size of their archive without seeing a list.
 *
 * Uses React Native's built-in Animated API. A richer Skia version can replace
 * this later without changing its props.
 */

import { useEffect, useMemo, useState } from 'react';
import { Animated, Easing, StyleSheet, Text, View } from 'react-native';

import type { SinkLayer, SinkLayerCounts } from '@/core/types';
import { SINK_LAYERS_TOP_DOWN } from '@/engines/sink-engine';
import { COLORS, FONT_FAMILY, FONT_SIZE, RADIUS, SINK_LAYER_COLORS, SINK_LAYER_NAMES, SPACING } from '@/ui/theme';

interface SinkColumnProps {
  layerCounts: SinkLayerCounts;
}

/** Maximum particles drawn per band; more ideas just means a denser band. */
const MAX_PARTICLES_PER_LAYER = 14;

/** The four-band water column. */
export function SinkColumn({ layerCounts }: SinkColumnProps) {
  return (
    <View style={styles.column} accessibilityLabel={describeColumn(layerCounts)}>
      {SINK_LAYERS_TOP_DOWN.map((sinkLayer) => (
        <SinkBand key={sinkLayer} sinkLayer={sinkLayer} fragmentCount={layerCounts[sinkLayer]} />
      ))}
    </View>
  );
}

/** One depth band with its label, count and particles. */
function SinkBand({ sinkLayer, fragmentCount }: { sinkLayer: SinkLayer; fragmentCount: number }) {
  const particleCount = Math.min(fragmentCount, MAX_PARTICLES_PER_LAYER);
  // Stable pseudo-random positions per band so particles don't jump on every render.
  const particles = useMemo(
    () =>
      Array.from({ length: particleCount }, (_, particleIndex) => ({
        leftPercent: ((particleIndex * 37 + sinkLayer.length * 13) % 90) + 5,
        topPercent: ((particleIndex * 53 + sinkLayer.length * 7) % 70) + 10,
        size: 3 + (particleIndex % 3),
        delayMs: (particleIndex * 420) % 3000,
      })),
    [particleCount, sinkLayer]
  );

  return (
    <View style={[styles.band, { backgroundColor: SINK_LAYER_COLORS[sinkLayer] }]}>
      {particles.map((particle, particleIndex) => (
        <SinkingParticle key={particleIndex} {...particle} />
      ))}
      <Text style={styles.bandName}>{SINK_LAYER_NAMES[sinkLayer]}</Text>
      <Text style={styles.bandCount}>
        {fragmentCount === 0 ? '–' : fragmentCount}
      </Text>
    </View>
  );
}

interface SinkingParticleProps {
  leftPercent: number;
  topPercent: number;
  size: number;
  delayMs: number;
}

/** A dot that drifts slowly downward and fades, then loops. */
function SinkingParticle({ leftPercent, topPercent, size, delayMs }: SinkingParticleProps) {
  // useState (not useRef) so the lint rule knows this value is safe to read during render.
  const [driftProgress] = useState(() => new Animated.Value(0));

  useEffect(() => {
    const driftLoop = Animated.loop(
      Animated.sequence([
        Animated.delay(delayMs),
        Animated.timing(driftProgress, {
          toValue: 1,
          duration: 6000,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(driftProgress, { toValue: 0, duration: 0, useNativeDriver: true }),
      ])
    );
    driftLoop.start();
    return () => driftLoop.stop();
  }, [delayMs, driftProgress]);

  return (
    <Animated.View
      style={[
        styles.particle,
        {
          left: `${leftPercent}%`,
          top: `${topPercent}%`,
          width: size,
          height: size,
          borderRadius: size / 2,
          opacity: driftProgress.interpolate({ inputRange: [0, 0.2, 0.8, 1], outputRange: [0, 0.7, 0.7, 0] }),
          transform: [{ translateY: driftProgress.interpolate({ inputRange: [0, 1], outputRange: [0, 18] }) }],
        },
      ]}
    />
  );
}

/** Screen-reader summary, e.g. "Surface 2 ideas, Shallows 5 ideas, …". */
function describeColumn(layerCounts: SinkLayerCounts): string {
  return SINK_LAYERS_TOP_DOWN.map((sinkLayer) => `${SINK_LAYER_NAMES[sinkLayer]} ${layerCounts[sinkLayer]} ideas`).join(', ');
}

const styles = StyleSheet.create({
  column: { borderRadius: RADIUS.lg, overflow: 'hidden' },
  band: {
    height: 64,
    paddingHorizontal: SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  bandName: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontWeight: '600' },
  bandCount: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, fontFamily: FONT_FAMILY.mono },
  particle: { position: 'absolute', backgroundColor: COLORS.accent },
});
