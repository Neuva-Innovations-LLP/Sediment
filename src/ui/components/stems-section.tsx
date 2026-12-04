/**
 * ui/components/stems-section.tsx
 *
 * The "Stems" part of the idea screen: the separate tracks of a song (vocals,
 * guitar, drums… exported from a DAW), a button to add them, and the way into
 * the mixer where each can be muted or soloed.
 *
 * Collapsed to a single line when the idea has no stems, so lyric sheets that
 * never need them stay uncluttered.
 */

import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDuration } from '@/core/labels';
import type { Fragment, Take } from '@/core/types';
import { attachStemsAsync, removeTakeAsync, type AttachManyResult } from '@/services/take-service';
import { AppButton } from '@/ui/components/app-button';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, SPACING } from '@/ui/theme';

interface StemsSectionProps {
  fragment: Fragment;
  /** The idea's takes of kind 'stem', oldest first. */
  stems: Take[];
  onChangedAsync: () => Promise<void>;
}

/** Shows an alert listing files that couldn't be added. */
export function reportFailedFiles(attachResult: AttachManyResult, noun: string): void {
  if (attachResult.failedFiles.length === 0) return;
  const lines = attachResult.failedFiles.map((failedFile) => `${failedFile.fileName}: ${failedFile.reason}`).join('\n');
  const heading = attachResult.attachedCount > 0 ? `Some ${noun} weren’t added` : `Couldn’t add the ${noun}`;
  Alert.alert(heading, lines);
}

/** Stems list, add button and mixer link. */
export function StemsSection({ fragment, stems, onChangedAsync }: StemsSectionProps) {
  const database = useSQLiteContext();
  const [isAttaching, setIsAttaching] = useState(false);

  const addStemsAsync = async () => {
    if (isAttaching) return;
    setIsAttaching(true);
    try {
      const attachResult = await attachStemsAsync(database, fragment);
      if (attachResult) reportFailedFiles(attachResult, 'tracks');
      await onChangedAsync();
    } finally {
      setIsAttaching(false);
    }
  };

  const confirmRemove = (stem: Take, stemName: string) => {
    Alert.alert(`Delete “${stemName}”?`, 'The track is deleted from this phone. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Delete', style: 'destructive', onPress: () => void removeTakeAsync(database, stem).then(onChangedAsync) },
    ]);
  };

  return (
    <View style={styles.section}>
      <Text style={styles.heading}>Stems</Text>
      {stems.length === 0 ? (
        <Text style={styles.hint}>
          Add the separate tracks of a song (vocals, guitar, drums) to play them together and mute or solo each one.
        </Text>
      ) : (
        <View style={styles.list}>
          {stems.map((stem, stemIndex) => {
            const stemName = stem.label ?? `Track ${stemIndex + 1}`;
            return (
              <Pressable
                key={stem.id}
                onLongPress={() => confirmRemove(stem, stemName)}
                accessibilityHint="Long-press to delete"
                style={styles.row}
              >
                <Text style={styles.duration}>{stem.durationMs !== null ? formatDuration(stem.durationMs) : '–:––'}</Text>
                <Text style={styles.name} numberOfLines={1}>
                  {stemName}
                </Text>
              </Pressable>
            );
          })}
        </View>
      )}
      <View style={styles.buttonRow}>
        {stems.length > 0 && (
          <AppButton
            label="Open mixer"
            variant="primary"
            style={styles.flexButton}
            onPress={() => router.push({ pathname: '/stems/[fragmentId]', params: { fragmentId: fragment.id } })}
          />
        )}
        <AppButton
          label={isAttaching ? 'Adding…' : 'Add tracks'}
          onPress={addStemsAsync}
          isDisabled={isAttaching}
          style={styles.flexButton}
          accessibilityHint="Pick one or more audio files exported from your DAW"
        />
      </View>
      {stems.length > 0 && <Text style={styles.footnote}>Long-press a track to delete it.</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm, marginTop: SPACING.md },
  heading: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontWeight: '600' },
  hint: { color: COLORS.textMuted, fontSize: FONT_SIZE.body, lineHeight: 21 },
  list: { borderTopWidth: HAIRLINE_WIDTH, borderTopColor: COLORS.border },
  row: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderBottomWidth: HAIRLINE_WIDTH,
    borderBottomColor: COLORS.border,
  },
  duration: { color: COLORS.accent, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono, width: 44 },
  name: { flex: 1, color: COLORS.textPrimary, fontSize: FONT_SIZE.body },
  buttonRow: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.xs },
  flexButton: { flex: 1 },
  footnote: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption },
});
