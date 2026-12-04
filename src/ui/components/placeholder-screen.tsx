/**
 * ui/components/placeholder-screen.tsx
 *
 * Temporary screen body used by the iteration-1 navigation skeleton.
 * Each route renders this until its real implementation lands.
 * TODO(iteration-4): remove once every screen is implemented.
 */

import { StyleSheet, Text, View } from 'react-native';

import { COLORS, FONT_SIZE, SPACING } from '@/ui/theme';

interface PlaceholderScreenProps {
  /** Screen name shown in large type. */
  title: string;
  /** One line describing what this screen will do. */
  description: string;
}

/** A centred title + description, used while a screen is still a stub. */
export function PlaceholderScreen({ title, description }: PlaceholderScreenProps) {
  return (
    <View style={styles.container}>
      <Text style={styles.title}>{title}</Text>
      <Text style={styles.description}>{description}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: SPACING.lg,
    backgroundColor: COLORS.background,
  },
  title: { color: COLORS.textPrimary, fontSize: FONT_SIZE.title, fontWeight: '600' },
  description: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, marginTop: SPACING.sm, textAlign: 'center' },
});
