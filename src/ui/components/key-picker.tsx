/**
 * ui/components/key-picker.tsx
 *
 * Major / minor and the twelve roots, used wherever a key is chosen (a
 * song's key and tempo sheet, the Chords & keys tool), so picking a key
 * looks and works the same everywhere.
 */

import { View, StyleSheet } from 'react-native';

import { KEY_ROOTS, type KeyQuality, type KeyRoot } from '@/core/musical-details';
import { ChoiceChips } from '@/ui/components/choice-chips';
import { SPACING } from '@/ui/theme';

const QUALITY_CHOICES = [
  { value: 'major' as const, label: 'Major' },
  { value: 'minor' as const, label: 'Minor' },
];

interface KeyPickerProps {
  /** Null when no key is set yet. */
  keyRoot: KeyRoot | null;
  keyQuality: KeyQuality;
  onChangeRoot: (keyRoot: KeyRoot) => void;
  onChangeQuality: (keyQuality: KeyQuality) => void;
}

/** Quality row above a 6 × 2 grid of roots ("Am" style labels for minor). */
export function KeyPicker({ keyRoot, keyQuality, onChangeRoot, onChangeQuality }: KeyPickerProps) {
  const rootChoices = KEY_ROOTS.map((root) => ({
    value: root,
    label: keyQuality === 'minor' ? `${root}m` : root,
    accessibilityLabel: `${root} ${keyQuality}`,
  }));
  return (
    <View style={styles.wrapper}>
      <ChoiceChips choices={QUALITY_CHOICES} value={keyQuality} onChange={onChangeQuality} />
      <ChoiceChips choices={rootChoices} value={keyRoot} onChange={onChangeRoot} columns={6} />
    </View>
  );
}

const styles = StyleSheet.create({
  wrapper: { gap: SPACING.sm },
});
