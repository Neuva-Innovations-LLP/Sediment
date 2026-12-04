/**
 * ui/components/fragment-row.tsx
 *
 * One line in a list of ideas (Surface list, Workbench, Released): the idea's
 * generated cover, its title, and underneath the age, key/tempo and the start
 * of the text, with the recording length (or "text") on the right in mono,
 * like a tape log.
 */

import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDuration, formatRelativeAge } from '@/core/labels';
import { formatMusicalDetails } from '@/core/musical-details';
import type { Fragment } from '@/core/types';
import { CoverArt } from '@/ui/components/cover-art';
import { COLORS, FONT_FAMILY, FONT_SIZE, SPACING } from '@/ui/theme';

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
      <CoverArt seed={fragment.id} musicalKey={fragment.musicalKey} tempoBpm={fragment.tempoBpm} size={48} />
      <View style={styles.textColumn}>
        <Text style={styles.title} numberOfLines={1}>
          {fragment.title ?? 'Untitled'}
        </Text>
        <Text style={styles.detail} numberOfLines={1}>
          {detailParts.join(' · ')}
          {fragment.body ? `  ${fragment.body.replace(/\s+/g, ' ')}` : ''}
        </Text>
      </View>
      <Text style={styles.rightLabel}>{leftLabel}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingVertical: SPACING.sm },
  pressed: { opacity: 0.6 },
  rightLabel: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  textColumn: { flex: 1 },
  title: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge - 1, fontWeight: '600' },
  detail: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, marginTop: 3 },
});
