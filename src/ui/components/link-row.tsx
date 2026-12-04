/**
 * ui/components/link-row.tsx
 *
 * A full-width row that opens another screen: label on the left, optional
 * value and a chevron on the right, hairline underneath. Used for settings
 * and About navigation lists.
 */

import { Pressable, StyleSheet, Text, View } from 'react-native';

import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, SPACING } from '@/ui/theme';

interface LinkRowProps {
  label: string;
  /** Short text shown before the chevron, e.g. a version number. */
  value?: string;
  onPress: () => void;
}

/** A tappable navigation row. */
export function LinkRow({ label, value, onPress }: LinkRowProps) {
  return (
    <Pressable accessibilityRole="link" onPress={onPress} style={({ pressed }) => [styles.row, pressed && styles.pressed]}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.trailing}>
        {value && <Text style={styles.value}>{value}</Text>}
        <View style={styles.chevron} />
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.md - 2,
    borderBottomWidth: HAIRLINE_WIDTH,
    borderBottomColor: COLORS.border,
  },
  pressed: { opacity: 0.6 },
  label: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body },
  trailing: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  value: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  // A chevron drawn from two borders of a rotated square.
  chevron: {
    width: 7,
    height: 7,
    borderTopWidth: 1.5,
    borderRightWidth: 1.5,
    borderColor: COLORS.textMuted,
    transform: [{ rotate: '45deg' }],
  },
});
