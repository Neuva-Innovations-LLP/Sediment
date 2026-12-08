/**
 * ui/components/combine-sheet.tsx
 *
 * Picks the idea to combine into: Workbench songs first, then titled ideas
 * still sinking. Explains in one line what Combine does, since it changes two
 * ideas at once. The list is loaded by the screen and passed in.
 */

import { Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { formatMusicalDetails } from '@/core/musical-details';
import type { Fragment } from '@/core/types';
import { CoverArt } from '@/ui/components/cover-art';
import { COLORS, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SPACING, TYPE } from '@/ui/theme';

interface CombineSheetProps {
  /** Null while closed. */
  targets: Fragment[] | null;
  /** Name of the idea being combined, for the explanation. */
  sourceName: string;
  isBusy: boolean;
  onPick: (target: Fragment) => void;
  onClose: () => void;
}

/** Bottom sheet listing combine targets. */
export function CombineSheet({ targets, sourceName, isBusy, onPick, onClose }: CombineSheetProps) {
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={targets !== null} transparent animationType="slide" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={styles.backdropTapArea} onPress={onClose} accessibilityLabel="Close" />
        <View style={[styles.sheet, { paddingBottom: insets.bottom + SPACING.md }]}>
          <Text style={TYPE.sectionTitle}>Combine into…</Text>
          <Text style={styles.explanation}>
            {sourceName}’s recordings join the idea you pick as takes, and its words are added under its lyrics. The original
            goes to Released, where you can restore it for 30 days.
          </Text>
          <ScrollView style={styles.list}>
            {(targets ?? []).map((target, targetIndex) => {
              const isFirstSinking = target.state === 'sinking' && (targetIndex === 0 || targets?.[targetIndex - 1].state === 'workbench');
              return (
                <View key={target.id}>
                  {targetIndex === 0 && target.state === 'workbench' && <Text style={styles.groupLabel}>Workbench</Text>}
                  {isFirstSinking && <Text style={styles.groupLabel}>Other ideas</Text>}
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Combine into ${target.title ?? 'untitled idea'}`}
                    disabled={isBusy}
                    onPress={() => onPick(target)}
                    style={({ pressed }) => [styles.row, pressed && styles.pressed]}
                  >
                    <CoverArt seed={target.id} musicalKey={target.musicalKey} tempoBpm={target.tempoBpm} size={44} />
                    <View style={styles.rowText}>
                      <Text style={styles.rowTitle} numberOfLines={1}>
                        {target.title ?? 'Untitled'}
                      </Text>
                      {formatMusicalDetails(target.musicalKey, target.tempoBpm) !== '' && (
                        <Text style={styles.rowDetail}>{formatMusicalDetails(target.musicalKey, target.tempoBpm)}</Text>
                      )}
                    </View>
                  </Pressable>
                </View>
              );
            })}
          </ScrollView>
          {isBusy && <Text style={styles.explanation}>Combining…</Text>}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: 'rgba(0, 0, 0, 0.55)' },
  backdropTapArea: { flex: 1 },
  sheet: {
    maxHeight: '80%',
    padding: SPACING.lg,
    gap: SPACING.md,
    borderTopLeftRadius: RADIUS.lg,
    borderTopRightRadius: RADIUS.lg,
    backgroundColor: COLORS.surface,
  },
  explanation: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, lineHeight: 21 },
  list: { flexGrow: 0 },
  groupLabel: { ...TYPE.label, marginTop: SPACING.sm, marginBottom: SPACING.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingVertical: SPACING.sm, borderBottomWidth: HAIRLINE_WIDTH, borderBottomColor: COLORS.border },
  pressed: { opacity: 0.6 },
  rowText: { flex: 1, gap: 2 },
  rowTitle: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontWeight: '600' },
  rowDetail: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption },
});
