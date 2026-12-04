/**
 * ui/components/transport-icons.tsx
 *
 * Play and pause glyphs drawn with Views (no icon font), sized for the round
 * accent buttons used by every player in the app.
 */

import { StyleSheet, View } from 'react-native';

import { COLORS } from '@/ui/theme';

/** Right-pointing triangle drawn with borders. */
export function PlayIcon() {
  return <View style={styles.playTriangle} />;
}

/** Two vertical bars. */
export function PauseIcon() {
  return (
    <View style={styles.pauseIcon}>
      <View style={styles.pauseBar} />
      <View style={styles.pauseBar} />
    </View>
  );
}

const styles = StyleSheet.create({
  playTriangle: {
    width: 0,
    height: 0,
    marginLeft: 3, // optical centring: a triangle's visual centre sits left of its box centre
    borderTopWidth: 8,
    borderBottomWidth: 8,
    borderLeftWidth: 13,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftColor: COLORS.onAccent,
  },
  pauseIcon: { flexDirection: 'row', gap: 4 },
  pauseBar: { width: 4, height: 15, borderRadius: 1, backgroundColor: COLORS.onAccent },
});
