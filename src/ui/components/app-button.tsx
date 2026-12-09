/**
 * ui/components/app-button.tsx
 *
 * The one button used across the app, in three looks:
 * - 'primary'   : signal orange, for the main action on a screen
 * - 'secondary' : a quiet filled pill, for everything else
 * - 'ghost'     : text only, for low-emphasis actions
 * A custom `tintColor` recolours secondary buttons (used by the decision bar).
 * An optional icon sits before the label (Play, Shuffle). It shrinks a
 * little while held (ui/motion.ts).
 */

import { Animated, Pressable, StyleSheet, Text, type StyleProp, type ViewStyle } from 'react-native';

import { Icon, type IconName } from '@/ui/icons';
import { PRESS_SCALE, usePressScale } from '@/ui/motion';
import { COLORS, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

type AppButtonVariant = 'primary' | 'secondary' | 'ghost';

interface AppButtonProps {
  label: string;
  onPress: () => void;
  variant?: AppButtonVariant;
  /** Overrides the border/text colour of a secondary button. */
  tintColor?: string;
  isDisabled?: boolean;
  style?: StyleProp<ViewStyle>;
  /** Read by screen readers instead of the label, when the label alone is unclear. */
  accessibilityHint?: string;
  /** Icon shown before the label. */
  icon?: IconName;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** A pressable, accessible button following the Sediment theme. */
export function AppButton({ label, onPress, variant = 'secondary', tintColor, isDisabled = false, style, accessibilityHint, icon }: AppButtonProps) {
  const { onPressIn, onPressOut, pressStyle } = usePressScale(PRESS_SCALE.button);
  const contentColor = variant === 'primary' ? COLORS.onAccent : variant === 'ghost' ? COLORS.textSecondary : (tintColor ?? COLORS.textPrimary);

  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled }}
      accessibilityHint={accessibilityHint}
      disabled={isDisabled}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={[
        styles.base,
        variant === 'primary' && styles.primary,
        variant === 'secondary' && [styles.secondary, tintColor ? { borderColor: tintColor } : null],
        variant === 'ghost' && styles.ghost,
        isDisabled ? styles.disabled : pressStyle,
        style,
      ]}
    >
      {icon && <Icon name={icon} size={18} color={contentColor} />}
      <Text style={[styles.label, { color: contentColor }]}>{label}</Text>
    </AnimatedPressable>
  );
}

const styles = StyleSheet.create({
  base: {
    minHeight: 48, // comfortable touch target
    paddingHorizontal: SPACING.lg,
    borderRadius: RADIUS.pill,
    flexDirection: 'row',
    gap: SPACING.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primary: { backgroundColor: COLORS.accent },
  secondary: {
    borderWidth: 1,
    borderColor: 'transparent',
    backgroundColor: COLORS.surfaceRaised,
  },
  ghost: { backgroundColor: 'transparent' },
  disabled: { opacity: 0.4 },
  label: { fontSize: FONT_SIZE.body, fontWeight: '700' },
});
