/**
 * app/fragment/[fragmentId].tsx
 *
 * Detail view for one idea, laid out like a song sheet: title, main recording
 * (with speed and loop), key and tempo, lyrics, then any extra recordings
 * ("takes") with buttons to record or attach another, the song's stems (with
 * a mixer) and any videos. Tags stored in the recording file (artist, album,
 * key, tempo…) fill "Song details" until the user types their own. Share it, and move it:
 * - Workbench idea → "Sink it" or "Release"
 * - Sinking idea (only reachable while on the Surface) → "Release"
 * - Released idea → "Restore"
 * Practice changes (speed, pitch, an A–B section) can be saved as a new song.
 * Text edits are saved when the user leaves a field; key and tempo when the sheet closes.
 */

import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { RELEASE_RETENTION_MS } from '@/core/constants';
import { formatCaptureMoment, formatRelativeAge } from '@/core/labels';
import type { Fragment, Take } from '@/core/types';
import { getSettingsAsync } from '@/data/settings-repository';
import { getTakesForFragmentAsync } from '@/data/take-repository';
import type { RenderChanges } from '@/engines/audio-render';
import type { TagField } from '@/engines/audio-tag-writer';
import { isFlatEqualizer, type EqualizerSettings } from '@/engines/equalizer';
import { useAudioMetadata } from '@/hooks/use-audio-metadata';
import { useFocusData } from '@/hooks/use-focus-data';
import { useNowMs } from '@/hooks/use-now';
import {
  getFragmentAsync,
  releaseFragmentAsync,
  restoreFragmentAsync,
  returnToSinkAsync,
  saveFragmentTextAsync,
  saveSyncedLyricsAsync,
  saveMusicalDetailsAsync,
  saveSongDetailsAsync,
  syncFragmentFileTagsAsync,
  type SongDetails,
  touchFragmentAsync,
} from '@/services/fragment-service';
import { analyseRecordingAsync } from '@/services/audio-analysis-service';
import { combineIdeasAsync, getCombineTargetsAsync } from '@/services/combine-service';
import { pickLyricsFileAsync } from '@/services/lyrics-file-service';
import { RenderError, saveAsNewSongAsync } from '@/services/render-service';
import { shareFragmentAsync, ShareError } from '@/services/share-service';
import { AddToPlaylistSheet, type PlaylistTarget } from '@/ui/components/add-to-playlist-sheet';
import { AnalysisPanel } from '@/ui/components/analysis-panel';
import { AppButton } from '@/ui/components/app-button';
import { AudioPlayerBar } from '@/ui/components/audio-player-bar';
import { CombineSheet } from '@/ui/components/combine-sheet';
import { MusicalDetailsRow, MusicalDetailsSheet } from '@/ui/components/musical-details';
import { RecordingsSection } from '@/ui/components/recordings-section';
import { SaveVersionSheet, toRenderOptions, type SaveVersionChoice } from '@/ui/components/save-version-sheet';
import { SongDetailsSection } from '@/ui/components/song-details-section';
import { StemsSection } from '@/ui/components/stems-section';
import { VideosSection } from '@/ui/components/videos-section';
import { LockableScrollView } from '@/ui/components/lockable-scroll-view';
import { KeyboardAvoider } from '@/ui/components/keyboard-avoider';
import { COLORS, FONT_FAMILY, FONT_SIZE, RADIUS, SPACING, TEXT_BOX_MAX_HEIGHT, TYPE } from '@/ui/theme';

/** Typing is saved this long after the user pauses. */
const TEXT_AUTOSAVE_MS = 700;

/** Plain-language label for each state. */
const STATE_LABELS: Record<Fragment['state'], string> = {
  sinking: 'In the sink',
  workbench: 'Workbench',
  released: 'Released',
};

export default function FragmentScreen() {
  const database = useSQLiteContext();
  const { fragmentId } = useLocalSearchParams<{ fragmentId: string }>();
  const loadFragmentAsync = useCallback(async () => {
    const loadedFragment = await getFragmentAsync(database, fragmentId);
    return loadedFragment ? { fragment: loadedFragment, takes: await getTakesForFragmentAsync(database, fragmentId) } : null;
  }, [database, fragmentId]);
  const { data: loadedIdea, isLoading, reloadAsync } = useFocusData(loadFragmentAsync);

  if (isLoading) return <View style={styles.screen} />;
  if (!loadedIdea) {
    return (
      <View style={[styles.screen, styles.content]}>
        <Text style={styles.meta}>This idea has been deleted.</Text>
      </View>
    );
  }
  // Keyed by id: the editor's text state starts from the loaded fragment and is
  // kept while the user types, even when the screen reloads on focus.
  return <FragmentEditor key={loadedIdea.fragment.id} fragment={loadedIdea.fragment} takes={loadedIdea.takes} onChangedAsync={reloadAsync} />;
}

interface FragmentEditorProps {
  fragment: Fragment;
  takes: Take[];
  onChangedAsync: () => Promise<void>;
}

/** Editable view of one loaded fragment. */
function FragmentEditor({ fragment, takes, onChangedAsync }: FragmentEditorProps) {
  const database = useSQLiteContext();
  const nowMs = useNowMs();
  const [titleText, setTitleText] = useState(fragment.title ?? '');
  const [bodyText, setBodyText] = useState(fragment.body ?? '');
  const [musicalKey, setMusicalKey] = useState(fragment.musicalKey);
  const [tempoBpm, setTempoBpm] = useState(fragment.tempoBpm);
  const [isDetailsSheetVisible, setIsDetailsSheetVisible] = useState(false);
  const [playlistTarget, setPlaylistTarget] = useState<PlaylistTarget | null>(null);
  const fileMetadata = useAudioMetadata(fragment.audioPath);
  const [combineTargets, setCombineTargets] = useState<Fragment[] | null>(null);
  const [isCombining, setIsCombining] = useState(false);
  const [versionChanges, setVersionChanges] = useState<RenderChanges | null>(null);
  const [equalizer, setEqualizer] = useState<EqualizerSettings | null>(null);
  const [isSavingVersion, setIsSavingVersion] = useState(false);
  const [songDetails, setSongDetails] = useState<SongDetails>({
    title: fragment.title,
    artist: fragment.artist,
    albumArtist: fragment.albumArtist,
    album: fragment.album,
    releaseYear: fragment.releaseYear,
    genre: fragment.genre,
    composer: fragment.composer,
    comment: fragment.comment,
  });
  const [fileNote, setFileNote] = useState<string | null>(null);
  // Title, lyrics, key and tempo changed on this visit: written into the
  // recording file when the page closes (once, not on every keystroke).
  const changedTagFieldsRef = useRef(new Set<TagField>());

  // Title and lyrics save shortly after typing pauses and when the page closes,
  // not only when the box loses focus, so they show in the player at once and
  // are never lost by leaving straight after typing.
  const savedTextRef = useRef({ titleText, bodyText });
  const saveTextAsync = async () => {
    if (savedTextRef.current.titleText === titleText && savedTextRef.current.bodyText === bodyText) return;
    if (savedTextRef.current.titleText !== titleText) changedTagFieldsRef.current.add('title');
    if (savedTextRef.current.bodyText !== bodyText) changedTagFieldsRef.current.add('lyrics');
    savedTextRef.current = { titleText, bodyText };
    await saveFragmentTextAsync(database, fragment, titleText, bodyText);
  };
  const saveTextRef = useRef(saveTextAsync);
  useEffect(() => {
    saveTextRef.current = saveTextAsync;
  });
  useEffect(() => {
    const timer = setTimeout(() => void saveTextRef.current(), TEXT_AUTOSAVE_MS);
    return () => clearTimeout(timer);
  }, [titleText, bodyText]);
  useEffect(
    () => () => {
      const changedFields = [...changedTagFieldsRef.current];
      void saveTextRef.current().then(() => syncFragmentFileTagsAsync(database, fragment.id, [...new Set([...changedFields, ...changedTagFieldsRef.current])]));
    },
    // Runs once, when the page closes; the refs hold the latest values.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const saveSongDetails = (nextDetails: SongDetails) => {
    setSongDetails(nextDetails);
    const nextTitle = nextDetails.title?.trim();
    if (nextTitle && nextTitle !== titleText.trim()) {
      // The sheet saves and writes the title itself.
      savedTextRef.current = { ...savedTextRef.current, titleText: nextTitle };
      setTitleText(nextTitle);
    }
    setFileNote('Saving…');
    void saveSongDetailsAsync(database, fragment.id, nextDetails).then((fileResult) => {
      if (!fileResult) setFileNote(null);
      else if (fileResult.status === 'written') setFileNote('Written into the audio file.');
      else setFileNote(`${fileResult.message} The details are saved in Sediment.`);
    });
  };
  /**
   * Reads a .txt / .lrc / .srt file into the lyrics; asks first when there are
   * lyrics already. A file with line times also sets the synced lyrics when
   * its words replace the song's.
   */
  const addLyricsFromFileAsync = async () => {
    const fileResult = await pickLyricsFileAsync();
    if (fileResult.status === 'cancelled') return;
    if (fileResult.status === 'failed') {
      Alert.alert('Couldn’t add the lyrics', fileResult.reason);
      return;
    }
    const applyFileLyrics = () => {
      setBodyText(fileResult.lyrics);
      if (fileResult.syncedLyrics) void saveSyncedLyricsAsync(database, fragment.id, fileResult.syncedLyrics);
    };
    if (!bodyText.trim()) {
      applyFileLyrics();
      return;
    }
    Alert.alert('This song already has lyrics', 'Replace them with the file’s lyrics, or add the file’s lyrics below?', [
      { text: 'Cancel', style: 'cancel' },
      { text: 'Add below', onPress: () => setBodyText((currentText) => `${currentText.trimEnd()}

${fileResult.lyrics}`) },
      { text: 'Replace', style: 'destructive', onPress: applyFileLyrics },
    ]);
  };

  /** Opens the tap-along screen that times each line to the recording. */
  const openLyricSyncAsync = async () => {
    await saveTextAsync();
    router.push({ pathname: '/lyrics-sync/[fragmentId]', params: { fragmentId: fragment.id } });
  };

  const fullTakes = takes.filter((take) => take.kind === 'take');
  const stems = takes.filter((take) => take.kind === 'stem');
  const videos = takes.filter((take) => take.kind === 'video');

  /** Runs a move action, then leaves the screen. Saves pending text first so edits aren't lost. */
  const moveAndCloseAsync = async (moveAsync: (currentFragment: Fragment) => Promise<void>) => {
    await saveTextAsync();
    await moveAsync(fragment);
    router.back();
  };

  const saveDetails = (nextMusicalKey: string | null, nextTempoBpm: number | null) => {
    setMusicalKey(nextMusicalKey);
    setTempoBpm(nextTempoBpm);
    changedTagFieldsRef.current.add('musicalKey');
    changedTagFieldsRef.current.add('tempoBpm');
    void saveMusicalDetailsAsync(database, fragment.id, nextMusicalKey, nextTempoBpm);
  };

  const openCombineAsync = async () => {
    await saveTextAsync();
    const targets = await getCombineTargetsAsync(database, { ...fragment, title: titleText.trim() || fragment.title });
    if (targets.length === 0) {
      Alert.alert('Nothing to combine with yet', 'Combine joins this idea into a Workbench song or another titled idea. There isn’t one yet.');
      return;
    }
    setCombineTargets(targets);
  };

  const combineIntoAsync = async (target: Fragment) => {
    if (isCombining) return;
    setIsCombining(true);
    try {
      const latestSource = await getFragmentAsync(database, fragment.id);
      if (!latestSource) return;
      await combineIdeasAsync(database, latestSource, target);
      setCombineTargets(null);
      // The original is released now; show the idea it joined.
      router.replace({ pathname: '/fragment/[fragmentId]', params: { fragmentId: target.id } });
    } catch (caughtError) {
      console.warn('[combine] failed:', caughtError);
      Alert.alert('Didn’t combine', 'Both ideas are unchanged. Try again.');
    } finally {
      setIsCombining(false);
    }
  };

  const openSaveVersionAsync = async (changes: RenderChanges) => {
    await saveTextAsync();
    const settings = await getSettingsAsync(database);
    setEqualizer(settings.equalizer);
    setVersionChanges(changes);
  };

  const saveVersionAsync = async (choice: SaveVersionChoice) => {
    if (isSavingVersion) return;
    setIsSavingVersion(true);
    try {
      const latestFragment = await getFragmentAsync(database, fragment.id);
      if (!latestFragment) return;
      const newSong = await saveAsNewSongAsync(database, latestFragment, choice.changes, toRenderOptions(choice, equalizer));
      setVersionChanges(null);
      Alert.alert('Saved', `“${newSong.title}” is in your Library.`, [
        { text: 'Stay here', style: 'cancel' },
        { text: 'Open it', onPress: () => router.push({ pathname: '/fragment/[fragmentId]', params: { fragmentId: newSong.id } }) },
      ]);
    } catch (caughtError) {
      console.warn('[render] failed:', caughtError);
      Alert.alert('Didn’t save', caughtError instanceof RenderError ? caughtError.message : 'Something went wrong. The original is unchanged.');
    } finally {
      setIsSavingVersion(false);
    }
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
    <KeyboardAvoider style={styles.screen}>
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
      <LockableScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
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
            // Remount when the main recording changes (e.g. first recording added to a lyric).
            key={fragment.audioPath}
            audioPath={fragment.audioPath}
            knownDurationMs={fragment.durationMs}
            onFirstPlay={() => void touchFragmentAsync(database, fragment.id)}
            hasPracticeControls
            lockScreenTitle={titleText.trim() || fragment.title || 'Idea'}
            tempoBpm={tempoBpm}
            onSaveAsNew={(changes) => void openSaveVersionAsync(changes)}
          />
        )}
        {fragment.audioPath && (
          <Pressable
            accessibilityRole="button"
            onPress={() => setPlaylistTarget({ fragmentId: fragment.id, takeId: null, name: titleText.trim() || 'This recording' })}
            hitSlop={8}
          >
            <Text style={styles.inlineAction}>Add to playlist</Text>
          </Pressable>
        )}

        <MusicalDetailsRow musicalKey={musicalKey} tempoBpm={tempoBpm} onPress={() => setIsDetailsSheetVisible(true)} />
        {fragment.audioPath && (
          <AnalysisPanel
            // Prefixed: the player above already uses the bare path as its key, and sibling keys must differ.
            key={`analysis:${fragment.audioPath}`}
            analyseAsync={() => analyseRecordingAsync(fragment.audioPath as string)}
            onUse={(foundKey, foundTempo) => saveDetails(foundKey ?? musicalKey, foundTempo ?? tempoBpm)}
          />
        )}
        <SongDetailsSection
          songDetails={songDetails}
          metadata={fileMetadata}
          musicalKey={musicalKey}
          tempoBpm={tempoBpm}
          fileNote={fileNote}
          onSaveSongDetails={saveSongDetails}
          onUseMusicalDetails={saveDetails}
        />

        <Text style={styles.sectionHeading}>Lyrics</Text>
        <TextInput
          style={styles.bodyInput}
          value={bodyText}
          onChangeText={setBodyText}
          onBlur={saveTextAsync}
          placeholder="Lyrics, chords, notes"
          placeholderTextColor={COLORS.textMuted}
          multiline
          accessibilityLabel="Lyrics or note"
        />
        {!bodyText.trim() && fileMetadata?.lyrics && (
          <AppButton label="Use the lyrics from the file" icon="lyrics" onPress={() => setBodyText(fileMetadata.lyrics ?? '')} />
        )}
        <AppButton label="Add lyrics from a file" icon="lyrics" variant="secondary" onPress={() => void addLyricsFromFileAsync()} />
        {fragment.audioPath && bodyText.trim() !== '' && (
          <AppButton
            label={fragment.syncedLyrics ? 'Lyrics are synced · Adjust timing' : 'Sync lyrics to the recording'}
            icon="timer"
            variant="secondary"
            onPress={() => void openLyricSyncAsync()}
          />
        )}

        <RecordingsSection
          fragment={fragment}
          takes={fullTakes}
          nowMs={nowMs}
          onChangedAsync={onChangedAsync}
          onBeforeRecordAsync={saveTextAsync}
          onAddToPlaylist={setPlaylistTarget}
        />

        <StemsSection fragment={fragment} stems={stems} onChangedAsync={onChangedAsync} />
        <VideosSection
          fragment={fragment}
          videos={videos}
          nowMs={nowMs}
          onChangedAsync={onChangedAsync}
          onAddToPlaylist={setPlaylistTarget}
        />

        <View style={styles.actions}>
          {fragment.state !== 'released' && <AppButton label="Combine into another idea" icon="merge" onPress={() => void openCombineAsync()} />}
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
      </LockableScrollView>

      <MusicalDetailsSheet
        isVisible={isDetailsSheetVisible}
        musicalKey={musicalKey}
        tempoBpm={tempoBpm}
        onClose={() => setIsDetailsSheetVisible(false)}
        onSave={saveDetails}
      />
      <SaveVersionSheet
        changes={versionChanges}
        baseTitle={titleText.trim() || fragment.title || 'Idea'}
        isEqualizerReady={equalizer !== null && equalizer.isEnabled && !isFlatEqualizer(equalizer.gainsDb)}
        isBusy={isSavingVersion}
        onSave={(choice) => void saveVersionAsync(choice)}
        onClose={() => setVersionChanges(null)}
      />
      <CombineSheet
        targets={combineTargets}
        sourceName={titleText.trim() || fragment.title || 'This idea'}
        isBusy={isCombining}
        onPick={(target) => void combineIntoAsync(target)}
        onClose={() => setCombineTargets(null)}
      />
      <AddToPlaylistSheet
        target={playlistTarget}
        onClose={() => setPlaylistTarget(null)}
        onAdded={(playlistName) => Alert.alert('Added', `Added to “${playlistName}”.`)}
      />
    </KeyboardAvoider>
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
  inlineAction: { color: COLORS.accent, fontSize: FONT_SIZE.caption },
  sectionHeading: { ...TYPE.sectionTitle, marginTop: SPACING.md },
  titleInput: { color: COLORS.textPrimary, fontSize: 28, fontWeight: '800', letterSpacing: -0.6, paddingVertical: SPACING.sm },
  bodyInput: {
    minHeight: 180,
    maxHeight: TEXT_BOX_MAX_HEIGHT, // longer lyrics scroll inside the box
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    color: COLORS.textPrimary,
    fontSize: FONT_SIZE.bodyLarge,
    lineHeight: 28, // roomy, like a lyric sheet
    textAlignVertical: 'top',
  },
  actions: { gap: SPACING.sm, marginTop: SPACING.md },
});
