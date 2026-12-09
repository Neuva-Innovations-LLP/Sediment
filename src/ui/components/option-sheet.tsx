/**
 * ui/components/option-sheet.tsx
 *
 * A bottom sheet with a short list of choices (sleep timer, pitch, speed).
 * The selected choice is marked; tapping one calls it and closes the sheet.
 */

import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { COLORS, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SPACING, TYPE } from '@/ui/theme';

/** One choice in the sheet. */
export interface SheetOption {
  label: string;
  isSelected?: boolean;
  onSelect: () => void;
}

interface OptionSheetProps {
  isVisible: boolean;
  title: string;
  /** A line under the title, e.g. how pitch works. */
  note?: string;
  options: SheetOption[];
  onClose: () => void;
}

/** List-of-choices sheet. */
export function OptionSheet({ isVisible, title, note, options, onClose }: OptionSheetProps) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={isVisible} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={styles.backdropTapArea} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + SPACING.md }]}>
          <View style={styles.handle} />
          <Text style={TYPE.sectionTitle}>{title}</Text>
          {note && <Text style={styles.note}>{note}</Text>}
          <View style={styles.list}>
            {options.map((option) => (
              <Pressable
                key={option.label}
                accessibilityRole="button"
                accessibilityState={{ selected: option.isSelected ?? false }}
                onPress={() => {
                  option.onSelect();
                  onClose();
                }}
                style={({ pressed }) => [styles.row, pressed && styles.pressed]}
              >
                <Text style={[styles.rowLabel, option.isSelected && styles.rowLabelSelected]}>{option.label}</Text>
                {option.isSelected && <View style={styles.dot} />}
              </Pressable>
            ))}
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.6)' },
  backdropTapArea: { flex: 1 },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: RADIUS.lg,
    borderTopRightRadius: RADIUS.lg,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.sm,
    gap: SPACING.sm,
  },
  handle: { alignSelf: 'center', width: 36, height: 4, borderRadius: 2, backgroundColor: COLORS.border, marginBottom: SPACING.sm },
  note: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption + 1, lineHeight: 18 },
  list: { marginTop: SPACING.xs },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: SPACING.md - 2,
    borderBottomWidth: HAIRLINE_WIDTH,
    borderBottomColor: COLORS.border,
  },
  pressed: { opacity: 0.6 },
  rowLabel: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge },
  rowLabelSelected: { color: COLORS.accent, fontWeight: '700' },
  dot: { width: 8, height: 8, borderRadius: 4, backgroundColor: COLORS.accent },
});
