/**
 * ui/components/save-version-sheet.tsx
 *
 * "Save as new song" from the practice tools. Shows what will change and the
 * new title, and offers:
 * - the whole recording or only the A–B section (when one is set), so a riff
 *   or a chorus can become its own clip;
 * - fade in and out (on by default for a section);
 * - even out the volume;
 * - the Settings equaliser (when it is switched on there).
 * The screen does the saving; this only collects the choices.
 */

import { useState } from 'react';
import { ActivityIndicator, Modal, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { describeRenderChanges, getVersionTitle, type RenderChanges } from '@/engines/audio-render';
import type { RenderOptions } from '@/services/render-service';
import { AppButton } from '@/ui/components/app-button';
import { COLORS, FONT_SIZE, RADIUS, SPACING, TYPE } from '@/ui/theme';

/** What the sheet hands back. */
export interface SaveVersionChoice {
  changes: RenderChanges;
  shouldFadeEdges: boolean;
  shouldEvenOutVolume: boolean;
  shouldUseEqualizer: boolean;
}

interface SaveVersionSheetProps {
  /** Null while closed. */
  changes: RenderChanges | null;
  baseTitle: string;
  /** True when the Settings equaliser is on and not flat. */
  isEqualizerReady: boolean;
  isBusy: boolean;
  onSave: (choice: SaveVersionChoice) => void;
  onClose: () => void;
}

/** Bottom sheet; its choices reset each time it opens. */
export function SaveVersionSheet({ changes, baseTitle, isEqualizerReady, isBusy, onSave, onClose }: SaveVersionSheetProps) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={changes !== null} transparent animationType="slide" onRequestClose={isBusy ? () => undefined : onClose}>
      <View style={styles.backdrop}>
        <Pressable style={styles.backdropTapArea} onPress={isBusy ? undefined : onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + SPACING.md }]}>
          {changes && (
            <SheetBody changes={changes} baseTitle={baseTitle} isEqualizerReady={isEqualizerReady} isBusy={isBusy} onSave={onSave} onClose={onClose} />
          )}
        </View>
      </View>
    </Modal>
  );
}

/** The sheet's contents (mounted per opening, so the switches start fresh). */
function SheetBody({ changes, baseTitle, isEqualizerReady, isBusy, onSave, onClose }: Omit<SaveVersionSheetProps, 'changes'> & { changes: RenderChanges }) {
  const hasSection = changes.section !== null;
  const [isSectionOnly, setIsSectionOnly] = useState(hasSection);
  const [shouldFadeEdges, setShouldFadeEdges] = useState(hasSection);
  const [shouldEvenOutVolume, setShouldEvenOutVolume] = useState(false);
  const [shouldUseEqualizer, setShouldUseEqualizer] = useState(isEqualizerReady);

  const chosenChanges: RenderChanges = { ...changes, section: isSectionOnly ? changes.section : null };
  const changeWords = describeRenderChanges(chosenChanges);

  return (
    <>
      <Text style={TYPE.sectionTitle}>Save as new song</Text>
      <Text style={styles.explanation}>
        {changeWords.length > 0 ? `${changeWords.join(' · ')}. ` : 'An exact copy. '}
        The new song keeps the words and details, with the key and tempo adjusted. The original stays as it is.
      </Text>
      <View style={styles.titleBox}>
        <Text style={styles.titleLabel}>New title</Text>
        <Text style={styles.titleText} numberOfLines={2}>
          {getVersionTitle(baseTitle, chosenChanges)}
        </Text>
      </View>

      {hasSection && <ChoiceRow label="Only the A–B section" value={isSectionOnly} onChange={setIsSectionOnly} isDisabled={isBusy} />}
      <ChoiceRow label="Fade in and out" value={shouldFadeEdges} onChange={setShouldFadeEdges} isDisabled={isBusy} />
      <ChoiceRow label="Even out the volume" value={shouldEvenOutVolume} onChange={setShouldEvenOutVolume} isDisabled={isBusy} />
      <ChoiceRow
        label="Use the equaliser"
        note={isEqualizerReady ? undefined : 'Switch it on in Settings first.'}
        value={shouldUseEqualizer && isEqualizerReady}
        onChange={setShouldUseEqualizer}
        isDisabled={isBusy || !isEqualizerReady}
      />

      {isBusy ? (
        <View style={styles.busyRow}>
          <ActivityIndicator color={COLORS.accent} />
          <Text style={styles.explanation}>Saving… long songs take a little while.</Text>
        </View>
      ) : (
        <View style={styles.buttons}>
          <AppButton label="Cancel" variant="ghost" onPress={onClose} style={styles.flexButton} />
          <AppButton
            label="Save"
            variant="primary"
            style={styles.flexButton}
            onPress={() => onSave({ changes: chosenChanges, shouldFadeEdges, shouldEvenOutVolume, shouldUseEqualizer: shouldUseEqualizer && isEqualizerReady })}
          />
        </View>
      )}
    </>
  );
}

/** A label with a switch. */
function ChoiceRow({ label, note, value, onChange, isDisabled }: { label: string; note?: string; value: boolean; onChange: (value: boolean) => void; isDisabled: boolean }) {
  return (
    <View style={styles.choiceRow}>
      <View style={styles.choiceText}>
        <Text style={styles.choiceLabel}>{label}</Text>
        {note && <Text style={styles.choiceNote}>{note}</Text>}
      </View>
      <Switch value={value} onValueChange={onChange} disabled={isDisabled} trackColor={{ true: COLORS.accent, false: COLORS.surfaceRaised }} accessibilityLabel={label} />
    </View>
  );
}

/** Turns the sheet's equaliser choice into render options. */
export function toRenderOptions(choice: SaveVersionChoice, equalizer: RenderOptions['equalizer']): RenderOptions {
  return { shouldFadeEdges: choice.shouldFadeEdges, shouldEvenOutVolume: choice.shouldEvenOutVolume, equalizer: choice.shouldUseEqualizer ? equalizer : null };
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.55)' },
  backdropTapArea: { flex: 1 },
  sheet: { padding: SPACING.lg, gap: SPACING.md, borderTopLeftRadius: RADIUS.lg, borderTopRightRadius: RADIUS.lg, backgroundColor: COLORS.surface },
  explanation: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, lineHeight: 21, flexShrink: 1 },
  titleBox: { gap: 2, padding: SPACING.md, borderRadius: RADIUS.md, backgroundColor: COLORS.surfaceRaised },
  titleLabel: { ...TYPE.label },
  titleText: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontWeight: '700' },
  choiceRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.md },
  choiceText: { flex: 1, gap: 2 },
  choiceLabel: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body },
  choiceNote: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption },
  busyRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingVertical: SPACING.sm },
  buttons: { flexDirection: 'row', gap: SPACING.sm },
  flexButton: { flex: 1 },
});
