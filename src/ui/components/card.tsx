/**
 * ui/components/card.tsx
 *
 * The rounded surface that groups one tool or setting, and its header line
 * (small caps title on the left, a quiet note or control on the right).
 * Shared so every tool screen has the same spacing and corners.
 */

import type { ReactNode } from 'react';
import { StyleSheet, Text, View, type StyleProp, type ViewStyle } from 'react-native';

import { COLORS, FONT_SIZE, RADIUS, SPACING, TYPE } from '@/ui/theme';

/** A rounded surface with padding and a gap between children. */
export function Card({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  return <View style={[styles.card, style]}>{children}</View>;
}

/** Title on the left; `meta` (text or a control) on the right. */
export function CardHeader({ title, meta }: { title: string; meta?: ReactNode }) {
  return (
    <View style={styles.header}>
      <Text style={[TYPE.label, styles.title]} numberOfLines={1}>
        {title}
      </Text>
      {typeof meta === 'string' ? <Text style={styles.meta}>{meta}</Text> : meta}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, padding: SPACING.md, gap: SPACING.md },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: SPACING.md },
  title: { flexShrink: 1 },
  meta: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption },
});
