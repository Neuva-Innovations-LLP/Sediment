/**
 * ui/components/recordings-section.tsx
 *
 * The "Recordings" part of the idea screen: every extra take attached to the
 * idea, plus the two ways to add one (record now, or pick an audio file).
 *
 * Takes are collapsed to one line each and expand into a player on tap, so a
 * lyric sheet with eight takes still reads as a lyric sheet.
 */

import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDuration, formatRelativeAge } from '@/core/labels';
import type { Fragment, Take } from '@/core/types';
import { attachAudioFileAsync, removeTakeAsync } from '@/services/take-service';
import type { PlaylistTarget } from '@/ui/components/add-to-playlist-sheet';
import { AppButton } from '@/ui/components/app-button';
import { AudioPlayerBar } from '@/ui/components/audio-player-bar';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, SPACING, TYPE } from '@/ui/theme';

interface RecordingsSectionProps {
  fragment: Fragment;
  takes: Take[];
  nowMs: number;
  /** Called after something changed (file attached, take removed) so the screen reloads. */
  onChangedAsync: () => Promise<void>;
  /** Saves pending text edits before leaving for the capture screen. */
  onBeforeRecordAsync: () => Promise<void>;
  /** Opens the add-to-playlist sheet for a take. */
  onAddToPlaylist: (target: PlaylistTarget) => void;
}

/** Takes list + add buttons. */
export function RecordingsSection({ fragment, takes, nowMs, onChangedAsync, onBeforeRecordAsync, onAddToPlaylist }: RecordingsSectionProps) {
  const database = useSQLiteContext();
  const [expandedTakeId, setExpandedTakeId] = useState<string | null>(null);
  const [isAttaching, setIsAttaching] = useState(false);
  const hasMainRecording = fragment.audioPath !== null;

  const recordAsync = async () => {
    await onBeforeRecordAsync();
    router.push({ pathname: '/capture', params: { mode: 'audio', attachTo: fragment.id } });
  };

  const attachFileAsync = async () => {
    if (isAttaching) return;
    setIsAttaching(true);
    try {
      const attachResult = await attachAudioFileAsync(database, fragment);
      if (attachResult.status === 'failed') Alert.alert('Couldn’t add the file', attachResult.reason);
      await onChangedAsync();
    } finally {
      setIsAttaching(false);
    }
  };

  const confirmRemove = (take: Take, takeName: string) => {
    Alert.alert(`Delete “${takeName}”?`, 'The recording is deleted from this phone. This can’t be undone.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () => void removeTakeAsync(database, take).then(onChangedAsync),
      },
    ]);
  };

  return (
    <View style={styles.section}>
      <Text style={styles.heading}>{hasMainRecording ? 'More recordings' : 'Recording'}</Text>
      {!hasMainRecording && <Text style={styles.hint}>Sing or play over these lyrics, or attach an audio file.</Text>}

      {takes.length > 0 && (
        <View style={styles.list}>
          {takes.map((take, takeIndex) => {
            // Take 1 is the main recording, so extra takes are numbered from 2.
            const takeName = take.label ?? `Take ${takeIndex + 2}`;
            const isExpanded = expandedTakeId === take.id;
            return (
              <View key={take.id} style={styles.takeRow}>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ expanded: isExpanded }}
                  onPress={() => setExpandedTakeId(isExpanded ? null : take.id)}
                  style={({ pressed }) => [styles.takeHeader, pressed && styles.pressed]}
                >
                  <Text style={styles.takeDuration}>{take.durationMs !== null ? formatDuration(take.durationMs) : '–:––'}</Text>
                  <Text style={styles.takeName} numberOfLines={1}>
                    {takeName}
                  </Text>
                  <Text style={styles.takeAge}>{formatRelativeAge(take.createdAt, nowMs)}</Text>
                </Pressable>
                {isExpanded && (
                  <View style={styles.takeBody}>
                    <AudioPlayerBar
                      audioPath={take.audioPath}
                      knownDurationMs={take.durationMs}
                      hasPracticeControls
                      lockScreenTitle={`${fragment.title ?? 'Idea'} · ${takeName}`}
                      tempoBpm={fragment.tempoBpm}
                    />
                    <View style={styles.takeActions}>
                      <Pressable
                        accessibilityRole="button"
                        onPress={() => onAddToPlaylist({ fragmentId: fragment.id, takeId: take.id, name: takeName })}
                        hitSlop={8}
                      >
                        <Text style={styles.actionLabel}>Add to playlist</Text>
                      </Pressable>
                      <Pressable accessibilityRole="button" onPress={() => confirmRemove(take, takeName)} hitSlop={8}>
                        <Text style={styles.removeLabel}>Delete this recording</Text>
                      </Pressable>
                    </View>
                  </View>
                )}
              </View>
            );
          })}
        </View>
      )}

      <View style={styles.buttonRow}>
        <AppButton label="Record" onPress={recordAsync} style={styles.flexButton} accessibilityHint="Records and adds it to this idea" />
        <AppButton
          label={isAttaching ? 'Adding…' : 'Add file'}
          onPress={attachFileAsync}
          isDisabled={isAttaching}
          style={styles.flexButton}
          accessibilityHint="Adds an audio file from your phone to this idea"
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: SPACING.sm, marginTop: SPACING.md },
  heading: { ...TYPE.sectionTitle },
  hint: { color: COLORS.textMuted, fontSize: FONT_SIZE.body },
  list: { borderTopWidth: HAIRLINE_WIDTH, borderTopColor: COLORS.border },
  takeRow: { borderBottomWidth: HAIRLINE_WIDTH, borderBottomColor: COLORS.border },
  takeHeader: { flexDirection: 'row', alignItems: 'baseline', gap: SPACING.md, paddingVertical: SPACING.md - 2 },
  pressed: { opacity: 0.6 },
  takeDuration: { color: COLORS.accent, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono, width: 44 },
  takeName: { flex: 1, color: COLORS.textPrimary, fontSize: FONT_SIZE.body },
  takeAge: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption },
  takeBody: { gap: SPACING.md, paddingBottom: SPACING.md },
  takeActions: { flexDirection: 'row', justifyContent: 'space-between' },
  actionLabel: { color: COLORS.accent, fontSize: FONT_SIZE.caption },
  removeLabel: { color: COLORS.release, fontSize: FONT_SIZE.caption },
  buttonRow: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.xs },
  flexButton: { flex: 1 },
});
