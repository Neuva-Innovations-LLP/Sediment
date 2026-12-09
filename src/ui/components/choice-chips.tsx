/**
 * ui/components/choice-chips.tsx
 *
 * A row (or grid) of choices where exactly one is picked: beats per bar,
 * major / minor, sharps or flats, key roots. One look everywhere: quiet
 * tiles, the picked one filled.
 */

import { Pressable, StyleSheet, Text, View } from 'react-native';

import { COLORS, FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

/** One choice. */
export interface Choice<Value> {
  value: Value;
  label: string;
  /** Read by screen readers instead of the label. */
  accessibilityLabel?: string;
}

interface ChoiceChipsProps<Value> {
  choices: readonly Choice<Value>[];
  /** The picked value; null when nothing is picked yet. */
  value: Value | null;
  onChange: (value: Value) => void;
  /** Tiles per row; leave out for one row that shares the width. */
  columns?: number;
  /** Monospaced labels, for numbers. */
  isMono?: boolean;
}

/** Single-choice tiles. */
export function ChoiceChips<Value extends string | number>({ choices, value, onChange, columns, isMono = false }: ChoiceChipsProps<Value>) {
  const tileWidth = columns ? (`${100 / columns - 1.2}%` as const) : undefined;
  return (
    <View style={[styles.row, columns !== undefined && styles.grid]} accessibilityRole="radiogroup">
      {choices.map((choice) => {
        const isSelected = choice.value === value;
        return (
          <Pressable
            key={String(choice.value)}
            accessibilityRole="radio"
            accessibilityLabel={choice.accessibilityLabel ?? choice.label}
            accessibilityState={{ selected: isSelected }}
            onPress={() => onChange(choice.value)}
            style={({ pressed }) => [styles.chip, tileWidth ? { width: tileWidth } : styles.flexChip, isSelected && styles.chipSelected, pressed && styles.pressed]}
          >
            <Text style={[styles.label, isMono && styles.mono, isSelected && styles.labelSelected]} numberOfLines={1}>
              {choice.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', gap: SPACING.xs },
  grid: { flexWrap: 'wrap' },
  chip: { height: 40, borderRadius: RADIUS.sm, backgroundColor: COLORS.surfaceRaised, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 4 },
  flexChip: { flex: 1 },
  chipSelected: { backgroundColor: COLORS.textPrimary },
  pressed: { opacity: 0.7 },
  label: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, fontWeight: '700' },
  mono: { fontFamily: FONT_FAMILY.mono },
  labelSelected: { color: COLORS.background },
});
