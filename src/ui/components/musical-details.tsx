/**
 * ui/components/musical-details.tsx
 *
 * Key and tempo for one idea.
 *
 * - <MusicalDetailsRow> : one quiet line on the idea screen ("Key  Am   Tempo  92").
 *                         Tapping it opens the sheet.
 * - <MusicalDetailsSheet>: bottom sheet with the key picker, tempo − / + and
 *                         tap tempo: the same controls as the Chords & keys
 *                         tool and the metronome.
 *
 * Kept behind one row on purpose: most ideas never get a key or tempo, and the
 * screen shouldn't look like a form because of the few that do.
 */

import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { clampTempoBpm, formatMusicalKey, formatShortKey, parseMusicalKey, type KeyQuality, type KeyRoot } from '@/core/musical-details';
import { AppButton } from '@/ui/components/app-button';
import { KeyPicker } from '@/ui/components/key-picker';
import { Stepper } from '@/ui/components/stepper';
import { TapTempoPad } from '@/ui/components/tap-tempo-pad';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SPACING } from '@/ui/theme';

/** Tempo the − / + buttons start from when none is set yet. */
const DEFAULT_TEMPO_BPM = 100;

interface MusicalDetailsRowProps {
  musicalKey: string | null;
  tempoBpm: number | null;
  onPress: () => void;
}

/** The tappable summary line. Shows a dash for anything not set. */
export function MusicalDetailsRow({ musicalKey, tempoBpm, onPress }: MusicalDetailsRowProps) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Key ${musicalKey ?? 'not set'}, tempo ${tempoBpm ? `${tempoBpm} beats per minute` : 'not set'}`}
      accessibilityHint="Set key and tempo"
      onPress={onPress}
      style={({ pressed }) => [styles.row, pressed && styles.rowPressed]}
    >
      <Text style={styles.rowLabel}>Key</Text>
      <Text style={styles.rowValue}>{musicalKey ? formatShortKey(musicalKey) : '—'}</Text>
      <Text style={[styles.rowLabel, styles.rowLabelGap]}>Tempo</Text>
      <Text style={styles.rowValue}>{tempoBpm ?? '—'}</Text>
      <Text style={styles.rowEdit}>Edit</Text>
    </Pressable>
  );
}

interface MusicalDetailsSheetProps {
  isVisible: boolean;
  musicalKey: string | null;
  tempoBpm: number | null;
  onClose: () => void;
  /** Called with the new values when the user taps Done. */
  onSave: (musicalKey: string | null, tempoBpm: number | null) => void;
}

/** Bottom sheet for picking key and tempo. Remounts its state each time it opens. */
export function MusicalDetailsSheet(props: MusicalDetailsSheetProps) {
  return (
    <Modal visible={props.isVisible} transparent animationType="slide" onRequestClose={props.onClose}>
      {props.isVisible && <SheetContent {...props} />}
    </Modal>
  );
}

function SheetContent({ musicalKey, tempoBpm, onClose, onSave }: MusicalDetailsSheetProps) {
  const insets = useSafeAreaInsets();
  const initialKey = parseMusicalKey(musicalKey);
  const [keyRoot, setKeyRoot] = useState<KeyRoot | null>(initialKey?.keyRoot ?? null);
  const [keyQuality, setKeyQuality] = useState<KeyQuality>(initialKey?.keyQuality ?? 'major');
  const [draftTempoBpm, setDraftTempoBpm] = useState<number | null>(tempoBpm);

  const nudgeTempo = (deltaBpm: number) => {
    setDraftTempoBpm((currentTempoBpm) => clampTempoBpm((currentTempoBpm ?? DEFAULT_TEMPO_BPM) + deltaBpm));
  };

  const save = () => {
    onSave(keyRoot ? formatMusicalKey(keyRoot, keyQuality) : null, draftTempoBpm);
    onClose();
  };

  return (
    <View style={styles.backdrop}>
      <Pressable style={styles.backdropTapArea} onPress={onClose} accessibilityLabel="Close" />
      <View style={[styles.sheet, { paddingBottom: insets.bottom + SPACING.md }]}>
        {/* Key */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Key</Text>
          {keyRoot && <ClearButton onPress={() => setKeyRoot(null)} />}
        </View>
        <KeyPicker keyRoot={keyRoot} keyQuality={keyQuality} onChangeRoot={setKeyRoot} onChangeQuality={setKeyQuality} />

        {/* Tempo */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Tempo</Text>
          {draftTempoBpm !== null && <ClearButton onPress={() => setDraftTempoBpm(null)} />}
        </View>
        <Stepper onDecrease={() => nudgeTempo(-1)} onIncrease={() => nudgeTempo(1)} decreaseLabel="Slower by one" increaseLabel="Faster by one">
          <View style={styles.tempoReadout}>
            <Text style={styles.tempoValue}>{draftTempoBpm ?? '—'}</Text>
            <Text style={styles.tempoUnit}>bpm</Text>
          </View>
        </Stepper>
        <TapTempoPad onTempo={setDraftTempoBpm} />

        <AppButton label="Done" variant="primary" onPress={save} />
      </View>
    </View>
  );
}

/** Small text button that clears one section. */
function ClearButton({ onPress }: { onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} hitSlop={10}>
      <Text style={styles.clearLabel}>Clear</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // Summary row
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    paddingVertical: SPACING.sm + 2,
    borderTopWidth: HAIRLINE_WIDTH,
    borderBottomWidth: HAIRLINE_WIDTH,
    borderColor: COLORS.border,
  },
  rowPressed: { opacity: 0.6 },
  rowLabel: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, marginRight: SPACING.sm },
  rowLabelGap: { marginLeft: SPACING.lg },
  rowValue: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontFamily: FONT_FAMILY.mono },
  rowEdit: { marginLeft: 'auto', color: COLORS.textSecondary, fontSize: FONT_SIZE.caption },

  // Sheet
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.55)' },
  backdropTapArea: { flex: 1 },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: RADIUS.lg,
    borderTopRightRadius: RADIUS.lg,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  sectionTitle: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontWeight: '600' },
  clearLabel: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body },
  tempoReadout: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: SPACING.xs },
  tempoValue: { color: COLORS.textPrimary, fontSize: FONT_SIZE.display, fontFamily: FONT_FAMILY.mono },
  tempoUnit: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption },
});
