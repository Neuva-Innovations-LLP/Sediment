/**
 * ui/components/track-row.tsx
 *
 * One row in a song list: cover, title, subtitle and length. The track
 * that's playing is drawn in the accent colour with a small level meter
 * beside its length; the meter moves while the music plays and rests when
 * it's paused. Memoised: lists re-render rows only when their props change.
 */

import { memo, useEffect, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDuration } from '@/core/labels';
import { useIsMusicPlaying } from '@/hooks/use-music-player';
import { CoverArt } from '@/ui/components/cover-art';
import { Icon } from '@/ui/icons';
import { PRESS_SCALE, usePressScale, useReducedMotion } from '@/ui/motion';
import { COLORS, FONT_FAMILY, FONT_SIZE, SPACING } from '@/ui/theme';

interface TrackRowProps {
  title: string;
  subtitle: string | null;
  durationMs: number | null;
  coverSeed: string;
  /** Key and tempo of the song, for the generated cover. */
  musicalKey?: string | null;
  tempoBpm?: number | null;
  isCurrent?: boolean;
  isVideo?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  /** Extra controls on the right (edit mode). */
  trailing?: React.ReactNode;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** A song, take or video in a list. */
export const TrackRow = memo(function TrackRow({
  title,
  subtitle,
  durationMs,
  coverSeed,
  musicalKey,
  tempoBpm,
  isCurrent = false,
  isVideo = false,
  onPress,
  onLongPress,
  trailing,
}: TrackRowProps) {
  const { onPressIn, onPressOut, pressStyle } = usePressScale(PRESS_SCALE.row);
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={[title, subtitle, isCurrent ? 'now playing' : null].filter(Boolean).join(', ')}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={[styles.row, pressStyle]}
    >
      <CoverArt seed={coverSeed} musicalKey={musicalKey} tempoBpm={tempoBpm} size={48} />
      <View style={styles.text}>
        <Text style={[styles.title, isCurrent && styles.titleCurrent]} numberOfLines={1}>
          {title}
        </Text>
        {subtitle && (
          <Text style={styles.subtitle} numberOfLines={1}>
            {subtitle}
          </Text>
        )}
      </View>
      {trailing ?? (
        <View style={styles.meta}>
          {isCurrent && <LevelMeter />}
          {isVideo ? (
            <Icon name="video" size={18} color={COLORS.textMuted} />
          ) : (
            <Text style={styles.duration}>{durationMs !== null ? formatDuration(durationMs) : ''}</Text>
          )}
        </View>
      )}
    </AnimatedPressable>
  );
});

/** Resting heights of the meter's bars, and how long each takes to rise and fall. */
const METER_BARS = [
  { restHeight: 8, cycleMs: 760 },
  { restHeight: 13, cycleMs: 940 },
  { restHeight: 5, cycleMs: 620 },
] as const;
/** Full height of a meter bar (the tallest it grows). */
const METER_HEIGHT = 13;

/** Three bars: "this one is playing". They bounce while music plays and rest when it's paused. */
function LevelMeter() {
  const isPlaying = useIsMusicPlaying();
  const isReduced = useReducedMotion();
  return (
    <View style={styles.meter}>
      {METER_BARS.map((bar, barIndex) => (
        <MeterBar key={barIndex} restHeight={bar.restHeight} cycleMs={bar.cycleMs} isMoving={isPlaying && !isReduced} />
      ))}
    </View>
  );
}

/** One meter bar, scaled on the native thread (no re-renders while it moves). */
function MeterBar({ restHeight, cycleMs, isMoving }: { restHeight: number; cycleMs: number; isMoving: boolean }) {
  const restScale = restHeight / METER_HEIGHT;
  const [scale] = useState(() => new Animated.Value(restScale));
  useEffect(() => {
    if (!isMoving) {
      Animated.timing(scale, {
        toValue: restScale,
        duration: 160,
        useNativeDriver: true,
      }).start();
      return;
    }
    const bounce = Animated.loop(
      Animated.sequence([
        Animated.timing(scale, {
          toValue: 1,
          duration: cycleMs / 2,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(scale, {
          toValue: 0.3,
          duration: cycleMs / 2,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );
    bounce.start();
    return () => bounce.stop();
  }, [cycleMs, isMoving, restScale, scale]);
  // Scales from the bottom edge: shift down by half the lost height.
  const translateY = scale.interpolate({
    inputRange: [0, 1],
    outputRange: [METER_HEIGHT / 2, 0],
  });
  return <Animated.View style={[styles.meterBar, { transform: [{ translateY }, { scaleY: scale }] }]} />;
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.sm,
  },
  text: { flex: 1, gap: 2 },
  title: {
    color: COLORS.textPrimary,
    fontSize: FONT_SIZE.bodyLarge - 1,
    fontWeight: '600',
  },
  titleCurrent: { color: COLORS.accent },
  subtitle: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption + 1 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  duration: {
    color: COLORS.textMuted,
    fontSize: FONT_SIZE.caption,
    fontFamily: FONT_FAMILY.mono,
  },
  meter: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 13 },
  meterBar: {
    width: 3,
    height: METER_HEIGHT,
    borderRadius: 1,
    backgroundColor: COLORS.accent,
  },
});
