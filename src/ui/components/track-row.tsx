/**
 * ui/components/track-row.tsx
 *
 * One row in a song list: cover, title, subtitle and length. The track
 * that's playing is drawn in the accent colour with a small level meter in
 * place of its number.
 */

import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDuration } from '@/core/labels';
import { CoverArt } from '@/ui/components/cover-art';
import { Icon } from '@/ui/icons';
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

/** A song, take or video in a list. */
export function TrackRow({ title, subtitle, durationMs, coverSeed, musicalKey, tempoBpm, isCurrent = false, isVideo = false, onPress, onLongPress, trailing }: TrackRowProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={[title, subtitle, isCurrent ? 'now playing' : null].filter(Boolean).join(', ')}
      onPress={onPress}
      onLongPress={onLongPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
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
          {isVideo ? <Icon name="video" size={18} color={COLORS.textMuted} /> : <Text style={styles.duration}>{durationMs !== null ? formatDuration(durationMs) : ''}</Text>}
        </View>
      )}
    </Pressable>
  );
}

/** Three static bars of different heights: "this one is playing". */
function LevelMeter() {
  return (
    <View style={styles.meter}>
      <View style={[styles.meterBar, { height: 8 }]} />
      <View style={[styles.meterBar, { height: 13 }]} />
      <View style={[styles.meterBar, { height: 5 }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingVertical: SPACING.sm },
  pressed: { opacity: 0.6 },
  text: { flex: 1, gap: 2 },
  title: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge - 1, fontWeight: '600' },
  titleCurrent: { color: COLORS.accent },
  subtitle: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption + 1 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  duration: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  meter: { flexDirection: 'row', alignItems: 'flex-end', gap: 2, height: 13 },
  meterBar: { width: 3, borderRadius: 1, backgroundColor: COLORS.accent },
});
