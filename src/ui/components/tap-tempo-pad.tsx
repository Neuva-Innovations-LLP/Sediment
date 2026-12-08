/**
 * ui/components/tap-tempo-pad.tsx
 *
 * Tap along to the beat to set a tempo. Used by the metronome and a song's
 * key and tempo sheet, with the same rules (core/musical-details.ts: a pause
 * over two seconds starts again), a small buzz on each tap and a tap count.
 */

import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Pressable, StyleSheet, Text } from 'react-native';

import { addTempoTap, calculateTapTempoBpm } from '@/core/musical-details';
import { COLORS, FONT_SIZE, HAIRLINE_WIDTH, RADIUS } from '@/ui/theme';

/** A dashed pad; calls `onTempo` once two or more taps give a tempo. */
export function TapTempoPad({ onTempo }: { onTempo: (tempoBpm: number) => void }) {
  const [tapTimesMs, setTapTimesMs] = useState<number[]>([]);

  const tap = () => {
    const nextTapTimesMs = addTempoTap(tapTimesMs, Date.now());
    setTapTimesMs(nextTapTimesMs);
    const tappedTempoBpm = calculateTapTempoBpm(nextTapTimesMs);
    if (tappedTempoBpm !== null) onTempo(tappedTempoBpm);
    void Haptics.selectionAsync();
  };

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel="Tap tempo"
      accessibilityHint="Tap along with the beat to set the tempo"
      onPress={tap}
      style={({ pressed }) => [styles.pad, pressed && styles.padPressed]}
    >
      <Text style={styles.label}>Tap</Text>
      <Text style={styles.hint}>{tapTimesMs.length === 0 ? 'Tap along to the beat' : tapTimesMs.length === 1 ? 'Keep going' : `${tapTimesMs.length} taps`}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  pad: {
    height: 80,
    borderRadius: RADIUS.md,
    borderWidth: HAIRLINE_WIDTH,
    borderColor: COLORS.border,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  padPressed: { backgroundColor: COLORS.surfaceRaised, borderColor: COLORS.accent },
  label: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontWeight: '600' },
  hint: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption },
});
