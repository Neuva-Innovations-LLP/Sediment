/**
 * ui/components/musical-details.tsx
 *
 * Key and tempo for one idea.
 *
 * - <MusicalDetailsRow> : one quiet line on the idea screen ("Key  Am   Tempo  92").
 *                         Tapping it opens the sheet.
 * - <MusicalDetailsSheet>: bottom sheet with a 12-note key grid, major/minor,
 *                         tempo − / + and tap tempo.
 *
 * Kept behind one row on purpose: most ideas never get a key or tempo, and the
 * screen shouldn't look like a form because of the few that do.
 */

import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import {
  addTempoTap,
  calculateTapTempoBpm,
  clampTempoBpm,
  formatMusicalKey,
  formatShortKey,
  KEY_ROOTS,
  parseMusicalKey,
  type KeyQuality,
  type KeyRoot,
} from '@/core/musical-details';
import { AppButton } from '@/ui/components/app-button';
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
  const [tapTimesMs, setTapTimesMs] = useState<number[]>([]);

  const handleTap = () => {
    const nextTapTimesMs = addTempoTap(tapTimesMs, Date.now());
    setTapTimesMs(nextTapTimesMs);
    const tappedTempoBpm = calculateTapTempoBpm(nextTapTimesMs);
    if (tappedTempoBpm !== null) setDraftTempoBpm(tappedTempoBpm);
    void Haptics.selectionAsync();
  };

  const nudgeTempo = (deltaBpm: number) => {
    setTapTimesMs([]);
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
        <View style={styles.segmented}>
          {(['major', 'minor'] as const).map((quality) => (
            <Pressable
              key={quality}
              accessibilityRole="button"
              accessibilityState={{ selected: keyQuality === quality }}
              onPress={() => setKeyQuality(quality)}
              style={[styles.segment, keyQuality === quality && styles.segmentActive]}
            >
              <Text style={[styles.segmentLabel, keyQuality === quality && styles.segmentLabelActive]}>
                {quality === 'major' ? 'Major' : 'Minor'}
              </Text>
            </Pressable>
          ))}
        </View>
        <View style={styles.keyGrid}>
          {KEY_ROOTS.map((root) => {
            const isSelected = keyRoot === root;
            return (
              <Pressable
                key={root}
                accessibilityRole="button"
                accessibilityState={{ selected: isSelected }}
                accessibilityLabel={`${root} ${keyQuality}`}
                onPress={() => setKeyRoot(root)}
                style={({ pressed }) => [styles.keyCell, isSelected && styles.keyCellSelected, pressed && styles.pressed]}
              >
                <Text style={[styles.keyCellLabel, isSelected && styles.keyCellLabelSelected]}>
                  {keyQuality === 'minor' ? `${root}m` : root}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Tempo */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Tempo</Text>
          {draftTempoBpm !== null && (
            <ClearButton
              onPress={() => {
                setDraftTempoBpm(null);
                setTapTimesMs([]);
              }}
            />
          )}
        </View>
        <View style={styles.tempoRow}>
          <AppButton label="−" onPress={() => nudgeTempo(-1)} style={styles.nudgeButton} accessibilityHint="Slower by one" />
          <View style={styles.tempoReadout}>
            <Text style={styles.tempoValue}>{draftTempoBpm ?? '—'}</Text>
            <Text style={styles.tempoUnit}>bpm</Text>
          </View>
          <AppButton label="+" onPress={() => nudgeTempo(1)} style={styles.nudgeButton} accessibilityHint="Faster by one" />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityHint="Tap along with the beat to set the tempo"
          onPress={handleTap}
          style={({ pressed }) => [styles.tapPad, pressed && styles.tapPadPressed]}
        >
          <Text style={styles.tapLabel}>Tap</Text>
          <Text style={styles.tapHint}>
            {tapTimesMs.length === 0 ? 'Tap along to the beat' : tapTimesMs.length === 1 ? 'Keep going' : `${tapTimesMs.length} taps`}
          </Text>
        </Pressable>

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
  segmented: {
    flexDirection: 'row',
    borderWidth: HAIRLINE_WIDTH,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    overflow: 'hidden',
  },
  segment: { flex: 1, paddingVertical: SPACING.sm, alignItems: 'center' },
  segmentActive: { backgroundColor: COLORS.surfaceRaised },
  segmentLabel: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body },
  segmentLabelActive: { color: COLORS.textPrimary, fontWeight: '600' },
  keyGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs + 2 },
  keyCell: {
    width: '15.4%', // six per row with the gaps
    aspectRatio: 1.15,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: RADIUS.sm,
    borderWidth: HAIRLINE_WIDTH,
    borderColor: COLORS.border,
  },
  keyCellSelected: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  keyCellLabel: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontFamily: FONT_FAMILY.mono },
  keyCellLabelSelected: { color: COLORS.onAccent, fontWeight: '700' },
  pressed: { opacity: 0.7 },
  tempoRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  nudgeButton: { width: 56 },
  tempoReadout: { flex: 1, flexDirection: 'row', alignItems: 'baseline', justifyContent: 'center', gap: SPACING.xs },
  tempoValue: { color: COLORS.textPrimary, fontSize: FONT_SIZE.display, fontFamily: FONT_FAMILY.mono },
  tempoUnit: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption },
  tapPad: {
    height: 88,
    borderRadius: RADIUS.md,
    borderWidth: HAIRLINE_WIDTH,
    borderColor: COLORS.border,
    borderStyle: 'dashed',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  tapPadPressed: { backgroundColor: COLORS.surfaceRaised, borderColor: COLORS.accent },
  tapLabel: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontWeight: '600' },
  tapHint: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption },
});
