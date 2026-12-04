/**
 * ui/components/fragment-row.tsx
 *
 * One line in a list of fragments (Surface list, Workbench, Released):
 * kind icon, title, age, duration and a preview of the text.
 */

import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDuration, formatRelativeAge } from '@/core/labels';
import type { Fragment } from '@/core/types';
import { COLORS, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

interface FragmentRowProps {
  fragment: Fragment;
  nowMs: number;
  onPress: () => void;
}

/** Icon per fragment kind. */
const KIND_ICONS: Record<Fragment['kind'], string> = { audio: '〰', text: '✎', mixed: '〰✎' };

/** A tappable summary row for one fragment. */
export function FragmentRow({ fragment, nowMs, onPress }: FragmentRowProps) {
  const detailParts = [formatRelativeAge(fragment.createdAt, nowMs)];
  if (fragment.durationMs !== null) detailParts.push(formatDuration(fragment.durationMs));

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.pressed]}
    >
      <Text style={styles.kindIcon}>{KIND_ICONS[fragment.kind]}</Text>
      <View style={styles.textColumn}>
        <Text style={styles.title} numberOfLines={1}>
          {fragment.title ?? 'Untitled'}
        </Text>
        <Text style={styles.detail} numberOfLines={1}>
          {detailParts.join(' · ')}
          {fragment.body ? `  “${fragment.body}”` : ''}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
  },
  pressed: { backgroundColor: COLORS.surfaceRaised },
  kindIcon: { color: COLORS.accent, fontSize: FONT_SIZE.bodyLarge, minWidth: 28, textAlign: 'center' },
  textColumn: { flex: 1 },
  title: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontWeight: '600' },
  detail: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, marginTop: 2 },
});
