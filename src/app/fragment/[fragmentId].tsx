/**
 * app/fragment/[fragmentId].tsx
 *
 * Detail view for one idea: play it (with speed and loop), edit its title,
 * text, key and tempo, share it, and move it:
 * - Workbench idea → "Sink it" or "Release"
 * - Sinking idea (only reachable while on the Surface) → "Release"
 * - Released idea → "Restore"
 * Text edits are saved when the user leaves a field; key and tempo when the sheet closes.
 */

import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useState } from 'react';
import { Alert, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { RELEASE_RETENTION_MS } from '@/core/constants';
import { formatCaptureMoment, formatRelativeAge } from '@/core/labels';
import type { Fragment } from '@/core/types';
import { useFocusData } from '@/hooks/use-focus-data';
import { useNowMs } from '@/hooks/use-now';
import {
  getFragmentAsync,
  releaseFragmentAsync,
  restoreFragmentAsync,
  returnToSinkAsync,
  saveFragmentTextAsync,
  saveMusicalDetailsAsync,
  touchFragmentAsync,
} from '@/services/fragment-service';
import { shareFragmentAsync, ShareError } from '@/services/share-service';
import { AppButton } from '@/ui/components/app-button';
import { AudioPlayerBar } from '@/ui/components/audio-player-bar';
import { MusicalDetailsRow, MusicalDetailsSheet } from '@/ui/components/musical-details';
import { COLORS, FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

/** Plain-language label for each state. */
const STATE_LABELS: Record<Fragment['state'], string> = {
  sinking: 'In the sink',
  workbench: 'Workbench',
  released: 'Released',
};

export default function FragmentScreen() {
  const database = useSQLiteContext();
  const { fragmentId } = useLocalSearchParams<{ fragmentId: string }>();
  const loadFragmentAsync = useCallback(() => getFragmentAsync(database, fragmentId), [database, fragmentId]);
  const { data: fragment, isLoading } = useFocusData(loadFragmentAsync);

  if (isLoading) return <View style={styles.screen} />;
  if (!fragment) {
    return (
      <View style={[styles.screen, styles.content]}>
        <Text style={styles.meta}>This idea has been deleted.</Text>
      </View>
    );
  }
  // Keyed by id: the editor's text state starts from the loaded fragment and is
  // kept while the user types, even when the screen reloads on focus.
  return <FragmentEditor key={fragment.id} fragment={fragment} />;
}

/** Editable view of one loaded fragment. */
function FragmentEditor({ fragment }: { fragment: Fragment }) {
  const database = useSQLiteContext();
  const nowMs = useNowMs();
  const [titleText, setTitleText] = useState(fragment.title ?? '');
  const [bodyText, setBodyText] = useState(fragment.body ?? '');
  const [musicalKey, setMusicalKey] = useState(fragment.musicalKey);
  const [tempoBpm, setTempoBpm] = useState(fragment.tempoBpm);
  const [isDetailsSheetVisible, setIsDetailsSheetVisible] = useState(false);

  const saveTextAsync = () => saveFragmentTextAsync(database, fragment, titleText, bodyText);

  /** Runs a move action, then leaves the screen. Saves pending text first so edits aren't lost. */
  const moveAndCloseAsync = async (moveAsync: (currentFragment: Fragment) => Promise<void>) => {
    await saveTextAsync();
    await moveAsync(fragment);
    router.back();
  };

  const saveDetails = (nextMusicalKey: string | null, nextTempoBpm: number | null) => {
    setMusicalKey(nextMusicalKey);
    setTempoBpm(nextTempoBpm);
    void saveMusicalDetailsAsync(database, fragment.id, nextMusicalKey, nextTempoBpm);
  };

  const shareAsync = async () => {
    try {
      await saveTextAsync();
      await shareFragmentAsync({ ...fragment, title: titleText.trim() || fragment.title, body: bodyText.trim() || null, musicalKey, tempoBpm });
    } catch (caughtError) {
      console.warn('[share] failed:', caughtError);
      Alert.alert('Couldn’t share', caughtError instanceof ShareError ? caughtError.message : 'Try again.');
    }
  };

  return (
    <KeyboardAvoidingView style={styles.screen} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <Stack.Screen
        options={{
          title: STATE_LABELS[fragment.state],
          headerRight: () => (
            <Pressable accessibilityRole="button" onPress={shareAsync} hitSlop={10}>
              <Text style={styles.headerAction}>Share</Text>
            </Pressable>
          ),
        }}
      />
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.meta}>
          {formatCaptureMoment(fragment.createdAt)} · {formatRelativeAge(fragment.createdAt, nowMs)}
        </Text>

        <TextInput
          style={styles.titleInput}
          value={titleText}
          onChangeText={setTitleText}
          onBlur={saveTextAsync}
          placeholder="Title"
          placeholderTextColor={COLORS.textMuted}
          accessibilityLabel="Title"
        />

        {fragment.audioPath && (
          <AudioPlayerBar
            audioPath={fragment.audioPath}
            knownDurationMs={fragment.durationMs}
            onFirstPlay={() => void touchFragmentAsync(database, fragment.id)}
            hasPracticeControls
          />
        )}

        <MusicalDetailsRow musicalKey={musicalKey} tempoBpm={tempoBpm} onPress={() => setIsDetailsSheetVisible(true)} />

        <TextInput
          style={styles.bodyInput}
          value={bodyText}
          onChangeText={setBodyText}
          onBlur={saveTextAsync}
          placeholder={fragment.audioPath ? 'Lyrics, chords, notes' : 'Write here'}
          placeholderTextColor={COLORS.textMuted}
          multiline
          accessibilityLabel="Lyrics or note"
        />

        <View style={styles.actions}>
          {fragment.state === 'workbench' && (
            <>
              <AppButton label="Back to the sink" onPress={() => moveAndCloseAsync((current) => returnToSinkAsync(database, current))} />
              <AppButton
                label="Release"
                tintColor={COLORS.release}
                onPress={() => moveAndCloseAsync((current) => releaseFragmentAsync(database, current))}
              />
            </>
          )}
          {fragment.state === 'sinking' && (
            <AppButton
              label="Release"
              tintColor={COLORS.release}
              onPress={() => moveAndCloseAsync((current) => releaseFragmentAsync(database, current))}
            />
          )}
          {fragment.state === 'released' && (
            <>
              <Text style={styles.meta}>
                Deleted permanently {fragment.releasedAt ? formatDeletionCountdown(fragment.releasedAt, nowMs) : 'soon'}.
              </Text>
              <AppButton
                label="Restore"
                variant="primary"
                onPress={() => moveAndCloseAsync((current) => restoreFragmentAsync(database, current))}
              />
            </>
          )}
        </View>
      </ScrollView>

      <MusicalDetailsSheet
        isVisible={isDetailsSheetVisible}
        musicalKey={musicalKey}
        tempoBpm={tempoBpm}
        onClose={() => setIsDetailsSheetVisible(false)}
        onSave={saveDetails}
      />
    </KeyboardAvoidingView>
  );
}

/** "in 12 days" until a released fragment is purged. */
function formatDeletionCountdown(releasedAt: number, nowMs: number): string {
  const remainingDays = Math.max(0, Math.ceil((releasedAt + RELEASE_RETENTION_MS - nowMs) / (24 * 60 * 60 * 1000)));
  return remainingDays === 0 ? 'today' : `in ${remainingDays} day${remainingDays === 1 ? '' : 's'}`;
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.md },
  meta: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  headerAction: { color: COLORS.accent, fontSize: FONT_SIZE.body, fontWeight: '600' },
  titleInput: { color: COLORS.textPrimary, fontSize: FONT_SIZE.title, fontWeight: '600', paddingVertical: SPACING.sm },
  bodyInput: {
    minHeight: 180,
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    marginTop: SPACING.sm,
    color: COLORS.textPrimary,
    fontSize: FONT_SIZE.bodyLarge,
    lineHeight: 26,
    textAlignVertical: 'top',
  },
  actions: { gap: SPACING.sm, marginTop: SPACING.md },
});
