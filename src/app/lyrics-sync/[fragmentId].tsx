/**
 * app/lyrics-sync/[fragmentId].tsx
 *
 * Sync lyrics: times each line of a song's lyrics to its recording, so Now
 * Playing can light up the line being sung and scroll with it.
 *
 * How: the song plays here, and the user taps the big button as each line
 * starts. The next line to tap is shown on the button. Tapping a line in the
 * list picks it as the next one (to redo from there) and jumps the song to
 * just before its time. "Back a line" undoes the last tap. Times already
 * saved are kept for lines that haven't changed. Saving writes the timings
 * as LRC (engines/lyric-sync.ts) into the idea; the plain lyrics stay as
 * they are.
 *
 * The recording plays in its own player here (expo-audio), which pauses the
 * music player through the shared audio focus.
 */

import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatDuration } from '@/core/labels';
import type { Fragment } from '@/core/types';
import { buildTimedLines, formatSyncedLyrics, getNextUntimedIndex, getSyncableLines, matchSavedTimes, parseSyncedLyrics, setLineTime } from '@/engines/lyric-sync';
import { useFocusData } from '@/hooks/use-focus-data';
import { claimAudioFocus, releaseAudioFocus } from '@/services/audio-session';
import { getAudioFileUri } from '@/services/audio-storage';
import { getFragmentAsync, saveSyncedLyricsAsync } from '@/services/fragment-service';
import { AppButton } from '@/ui/components/app-button';
import { LockableScrollView } from '@/ui/components/lockable-scroll-view';
import { ProgressBar } from '@/ui/components/progress-bar';
import { Icon } from '@/ui/icons';
import { COLORS, FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

/** Taps land a little after the line starts (reaction time); this much is taken off. */
const TAP_REACTION_MS = 150;
/** Jumping to a line starts the song this much before it, to hear it coming. */
const LINE_LEAD_IN_SECONDS = 2;
/** The "back" button's jump. */
const REWIND_SECONDS = 5;

export default function LyricsSyncScreen() {
  const database = useSQLiteContext();
  const { fragmentId } = useLocalSearchParams<{ fragmentId: string }>();
  const loadAsync = useCallback(() => getFragmentAsync(database, fragmentId), [database, fragmentId]);
  const { data: fragment, isLoading } = useFocusData(loadAsync);

  if (!fragment && isLoading) return <View style={styles.screen} />;
  if (!fragment || !fragment.audioPath || getSyncableLines(fragment.body).length === 0) {
    return (
      <View style={[styles.screen, styles.centered]}>
        <Stack.Screen options={{ title: 'Sync lyrics' }} />
        <Text style={styles.hint}>This song needs a recording and some lyrics first. Add them on its page.</Text>
      </View>
    );
  }
  return <LyricsSyncer key={fragment.id} fragment={fragment} audioPath={fragment.audioPath} />;
}

function LyricsSyncer({ fragment, audioPath }: { fragment: Fragment; audioPath: string }) {
  const database = useSQLiteContext();
  const player = useAudioPlayer(getAudioFileUri(audioPath), { updateInterval: 100 });
  const status = useAudioPlayerStatus(player);
  const [lines] = useState(() => getSyncableLines(fragment.body));
  const [times, setTimes] = useState<(number | null)[]>(() => matchSavedTimes(lines, parseSyncedLyrics(fragment.syncedLyrics)));
  const [nextIndex, setNextIndex] = useState(() => {
    const firstUntimed = getNextUntimedIndex(times);
    return firstUntimed >= lines.length ? 0 : firstUntimed;
  });
  const [isSaving, setIsSaving] = useState(false);
  const hasChangesRef = useRef(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const lineOffsets = useRef<number[]>([]);

  // Playing here pauses the music player and other players, and they pause this.
  const [focusOwner] = useState(() => ({ pause: () => player.pause() }));
  useEffect(() => () => releaseAudioFocus(focusOwner), [focusOwner]);

  const durationSeconds = status.duration > 0 ? status.duration : (fragment.durationMs ?? 0) / 1000;
  const timedCount = times.filter((timeMs) => timeMs !== null).length;
  const isComplete = timedCount === lines.length;

  // Keep the next line to tap in view.
  useEffect(() => {
    const offset = lineOffsets.current[nextIndex];
    if (offset !== undefined) scrollRef.current?.scrollTo({ y: Math.max(0, offset - 120), animated: true });
  }, [nextIndex]);

  const togglePlay = () => {
    if (status.playing) {
      player.pause();
      return;
    }
    claimAudioFocus(focusOwner);
    if (status.didJustFinish || (durationSeconds > 0 && status.currentTime >= durationSeconds - 0.05)) void player.seekTo(0);
    player.play();
  };

  const seekTo = (seconds: number) => void player.seekTo(Math.min(Math.max(0, seconds), Math.max(0, durationSeconds)));

  /** The main button: the next line starts now. */
  const tapLine = () => {
    if (nextIndex >= lines.length) return;
    if (!status.playing) {
      togglePlay();
      return;
    }
    const timeMs = Math.max(0, player.currentTime * 1000 - TAP_REACTION_MS);
    hasChangesRef.current = true;
    setTimes((current) => setLineTime(current, nextIndex, timeMs));
    setNextIndex((index) => index + 1);
  };

  /** Undoes the last tap: that line becomes the next one again, and the song goes back to just before it. */
  const backOneLine = () => {
    const lineIndex = Math.max(0, nextIndex - 1);
    const previousTime = times[lineIndex];
    hasChangesRef.current = true;
    setTimes((current) => current.map((timeMs, index) => (index === lineIndex ? null : timeMs)));
    setNextIndex(lineIndex);
    if (previousTime !== null) seekTo(previousTime / 1000 - LINE_LEAD_IN_SECONDS);
  };

  /** Picks a line as the next to tap, and jumps to just before it if it has a time. */
  const chooseLine = (lineIndex: number) => {
    setNextIndex(lineIndex);
    const lineTime = times[lineIndex] ?? (lineIndex > 0 ? times[lineIndex - 1] : 0);
    if (lineTime !== null && lineTime !== undefined) seekTo(lineTime / 1000 - LINE_LEAD_IN_SECONDS);
  };

  const startOver = () => {
    Alert.alert('Start over?', 'Clears every line’s time. Nothing is saved until you tap Save.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Start over',
        style: 'destructive',
        onPress: () => {
          hasChangesRef.current = true;
          setTimes(lines.map(() => null));
          setNextIndex(0);
          seekTo(0);
        },
      },
    ]);
  };

  const saveAsync = async () => {
    if (isSaving) return;
    const timedLines = buildTimedLines(lines, times);
    if (timedLines.length === 0) {
      Alert.alert('Nothing to save', 'Tap the button as each line starts while the song plays.');
      return;
    }
    setIsSaving(true);
    try {
      player.pause();
      await saveSyncedLyricsAsync(database, fragment.id, formatSyncedLyrics(timedLines));
      hasChangesRef.current = false;
      router.back();
    } catch (caughtError) {
      console.warn('[lyrics-sync] saving failed:', caughtError);
      Alert.alert('Couldn’t save', 'Try again.');
      setIsSaving(false);
    }
  };

  const removeTiming = () => {
    Alert.alert('Remove the timing?', 'The lyrics stay; Now Playing just stops following the song.', [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          player.pause();
          void saveSyncedLyricsAsync(database, fragment.id, null).then(() => router.back());
        },
      },
    ]);
  };

  const nextLine = lines[nextIndex];

  return (
    <SafeAreaView style={styles.screen} edges={['bottom']}>
      <Stack.Screen
        options={{
          title: 'Sync lyrics',
          headerRight: () => (
            <Pressable accessibilityRole="button" onPress={() => void saveAsync()} hitSlop={10} disabled={isSaving}>
              <Text style={styles.saveText}>{isSaving ? 'Saving…' : 'Save'}</Text>
            </Pressable>
          ),
        }}
      />
      <View style={styles.header}>
        <Text style={styles.title} numberOfLines={1}>
          {fragment.title ?? 'Untitled idea'}
        </Text>
        <Text style={styles.hint}>
          Play the song and tap the button each time a line starts. {timedCount} of {lines.length} lines timed.
        </Text>
      </View>

      <LockableScrollView ref={scrollRef} contentContainerStyle={styles.lineList}>
        {lines.map((line, lineIndex) => {
          const timeMs = times[lineIndex];
          const isNext = lineIndex === nextIndex;
          return (
            <Pressable
              key={`${lineIndex}:${line}`}
              accessibilityRole="button"
              accessibilityLabel={`${line}. ${timeMs !== null ? `Starts at ${formatDuration(timeMs)}.` : 'Not timed yet.'} Tap to time from here.`}
              onPress={() => chooseLine(lineIndex)}
              onLayout={(event) => {
                lineOffsets.current[lineIndex] = event.nativeEvent.layout.y;
              }}
              style={({ pressed }) => [styles.lineRow, isNext && styles.lineRowNext, pressed && styles.pressed]}
            >
              <Text style={[styles.lineTime, timeMs !== null && styles.lineTimeSet]}>{timeMs !== null ? formatDuration(timeMs) : '–:––'}</Text>
              <Text style={[styles.lineText, isNext && styles.lineTextNext, timeMs === null && !isNext && styles.lineTextUntimed]}>{line}</Text>
            </Pressable>
          );
        })}
        {fragment.syncedLyrics && <AppButton label="Remove the timing" variant="ghost" onPress={removeTiming} />}
      </LockableScrollView>

      <View style={styles.controls}>
        <ProgressBar currentSeconds={status.currentTime} durationSeconds={durationSeconds} onSeek={seekTo} />
        <View style={styles.transportRow}>
          <SmallButton icon="previous" label={`Back ${REWIND_SECONDS} seconds`} onPress={() => seekTo(status.currentTime - REWIND_SECONDS)} />
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={status.playing ? 'Pause' : 'Play'}
            onPress={togglePlay}
            hitSlop={8}
            style={({ pressed }) => [styles.playButton, pressed && styles.pressed]}
          >
            <Icon name={status.playing ? 'pause' : 'play'} size={26} color={COLORS.onAccent} />
          </Pressable>
          <SmallButton icon="repeat" label="Start over" onPress={startOver} />
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isComplete && nextIndex >= lines.length ? 'Every line is timed' : `Mark the start of: ${nextLine ?? ''}`}
          onPress={tapLine}
          disabled={nextIndex >= lines.length}
          style={({ pressed }) => [styles.tapButton, pressed && styles.tapButtonPressed, nextIndex >= lines.length && styles.dimmed]}
        >
          <Text style={styles.tapLabel}>{nextIndex >= lines.length ? 'Every line is timed' : status.playing ? 'Tap as this line starts' : 'Tap to play, then tap each line'}</Text>
          {nextLine && (
            <Text style={styles.tapLine} numberOfLines={2}>
              {nextLine}
            </Text>
          )}
        </Pressable>
        <View style={styles.footerRow}>
          <AppButton label="Back a line" variant="secondary" onPress={backOneLine} isDisabled={nextIndex === 0} style={styles.flexButton} />
          <AppButton label={isSaving ? 'Saving…' : 'Save'} onPress={() => void saveAsync()} isDisabled={isSaving || timedCount === 0} style={styles.flexButton} />
        </View>
      </View>
    </SafeAreaView>
  );
}

function SmallButton({ icon, label, onPress }: { icon: 'previous' | 'repeat'; label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} hitSlop={10} style={({ pressed }) => [styles.smallButton, pressed && styles.pressed]}>
      <Icon name={icon} size={22} color={COLORS.textPrimary} />
    </Pressable>
  );
}

const PLAY_BUTTON_SIZE = 56;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  centered: { alignItems: 'center', justifyContent: 'center', padding: SPACING.lg },
  header: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.md, gap: SPACING.xs },
  title: { color: COLORS.textPrimary, fontSize: FONT_SIZE.title, fontWeight: '700' },
  hint: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, lineHeight: 21 },
  saveText: { color: COLORS.accent, fontSize: FONT_SIZE.body, fontWeight: '700' },
  lineList: { padding: SPACING.lg, gap: 2 },
  lineRow: { flexDirection: 'row', alignItems: 'baseline', gap: SPACING.md, paddingVertical: SPACING.sm, paddingHorizontal: SPACING.sm, borderRadius: RADIUS.md },
  lineRowNext: { backgroundColor: COLORS.surface },
  lineTime: { width: 48, color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  lineTimeSet: { color: COLORS.accent },
  lineText: { flex: 1, color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, lineHeight: 24 },
  lineTextNext: { fontWeight: '800' },
  lineTextUntimed: { color: COLORS.textSecondary },
  controls: { paddingHorizontal: SPACING.lg, paddingTop: SPACING.sm, paddingBottom: SPACING.md, gap: SPACING.sm, backgroundColor: COLORS.background },
  transportRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.xl },
  smallButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  playButton: {
    width: PLAY_BUTTON_SIZE,
    height: PLAY_BUTTON_SIZE,
    borderRadius: PLAY_BUTTON_SIZE / 2,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tapButton: { borderRadius: RADIUS.lg, backgroundColor: COLORS.accent, paddingVertical: SPACING.lg, paddingHorizontal: SPACING.lg, alignItems: 'center', gap: 4 },
  tapButtonPressed: { opacity: 0.8, transform: [{ scale: 0.98 }] },
  tapLabel: { color: COLORS.onAccent, fontSize: FONT_SIZE.caption, fontWeight: '700', letterSpacing: 0.6, textTransform: 'uppercase', opacity: 0.85 },
  tapLine: { color: COLORS.onAccent, fontSize: FONT_SIZE.bodyLarge, fontWeight: '800', textAlign: 'center' },
  footerRow: { flexDirection: 'row', gap: SPACING.sm },
  flexButton: { flex: 1 },
  pressed: { opacity: 0.7 },
  dimmed: { opacity: 0.45 },
});
