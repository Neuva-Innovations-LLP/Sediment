/**
 * ui/components/fragment-row.tsx
 *
 * One line in a list of fragments (Surface list, Workbench, Released), laid
 * out like a tape log: a fixed-width left column with the recording length
 * (or "text"), then the title, and underneath the age, key/tempo and the
 * start of the text. Rows are separated by hairlines, not boxed as cards.
 */

import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDuration, formatRelativeAge } from '@/core/labels';
import { formatMusicalDetails } from '@/core/musical-details';
import type { Fragment } from '@/core/types';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, SPACING } from '@/ui/theme';

interface FragmentRowProps {
  fragment: Fragment;
  nowMs: number;
  onPress: () => void;
}

/** A tappable summary row for one fragment. */
export function FragmentRow({ fragment, nowMs, onPress }: FragmentRowProps) {
  const detailParts = [formatRelativeAge(fragment.createdAt, nowMs)];
  const musicalDetails = formatMusicalDetails(fragment.musicalKey, fragment.tempoBpm);
  if (musicalDetails) detailParts.push(musicalDetails);

  const leftLabel = fragment.durationMs !== null ? formatDuration(fragment.durationMs) : 'text';

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Text style={styles.leftLabel}>{leftLabel}</Text>
      <View style={styles.textColumn}>
        <Text style={styles.title} numberOfLines={1}>
          {fragment.title ?? 'Untitled'}
        </Text>
        <Text style={styles.detail} numberOfLines={1}>
          {detailParts.join(' · ')}
          {fragment.body ? `  ${fragment.body.replace(/\s+/g, ' ')}` : ''}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: SPACING.md,
    paddingVertical: SPACING.md - 2,
    borderBottomWidth: HAIRLINE_WIDTH,
    borderBottomColor: COLORS.border,
  },
  pressed: { opacity: 0.6 },
  leftLabel: { color: COLORS.accent, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono, width: 44 },
  textColumn: { flex: 1 },
  title: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontWeight: '600' },
  detail: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, marginTop: 3 },
});
