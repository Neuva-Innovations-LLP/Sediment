/**
 * ui/components/stepper.tsx
 *
 * − value + controls: tempo, concert pitch, transposing. One look and one
 * size of button everywhere, each with a spoken label.
 */

import type { ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { COLORS, FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

interface StepButtonProps {
  /** What the button shows: "−", "+", "+5". */
  label: string;
  /** What a screen reader says: "Faster by 5". */
  accessibilityLabel: string;
  onPress: () => void;
  isDisabled?: boolean;
  style?: StyleProp<ViewStyle>;
}

/** One square step button. */
export function StepButton({ label, accessibilityLabel, onPress, isDisabled = false, style }: StepButtonProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: isDisabled }}
      disabled={isDisabled}
      onPress={onPress}
      style={({ pressed }) => [styles.button, style, (pressed || isDisabled) && styles.dimmed]}
    >
      <Text style={[styles.label, label.length > 1 && styles.smallLabel]}>{label}</Text>
    </Pressable>
  );
}

interface StepperProps {
  onDecrease: () => void;
  onIncrease: () => void;
  decreaseLabel: string;
  increaseLabel: string;
  /** The value shown between the buttons. */
  children: ReactNode;
  isDecreaseDisabled?: boolean;
  isIncreaseDisabled?: boolean;
}

/** − [value] + */
export function Stepper({ onDecrease, onIncrease, decreaseLabel, increaseLabel, children, isDecreaseDisabled, isIncreaseDisabled }: StepperProps) {
  return (
    <View style={styles.row}>
      <StepButton label="−" accessibilityLabel={decreaseLabel} onPress={onDecrease} isDisabled={isDecreaseDisabled} />
      <View style={styles.value}>{children}</View>
      <StepButton label="+" accessibilityLabel={increaseLabel} onPress={onIncrease} isDisabled={isIncreaseDisabled} />
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  value: { flex: 1, alignItems: 'center', gap: 2 },
  button: { minWidth: 52, height: 46, paddingHorizontal: SPACING.sm, borderRadius: RADIUS.md, backgroundColor: COLORS.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  dimmed: { opacity: 0.5 },
  label: { color: COLORS.textPrimary, fontSize: 22, fontWeight: '700' },
  smallLabel: { fontSize: FONT_SIZE.body, fontFamily: FONT_FAMILY.mono },
});
