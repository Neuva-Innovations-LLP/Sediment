/**
 * app/listen.tsx
 *
 * Listen: Sediment as a music player. Plays a queue of recordings back to
 * back, with the idea's lyrics on screen while it plays.
 *
 * Sources (see engines/listen-queue.ts for why these three):
 * - Workbench   : every recording of the ideas being worked on
 * - Last 3 days : recent captures
 * - Shuffle     : random ideas from the Sink, one at a time, list hidden
 *
 * Playback keeps going with the screen off or the app in the background, with
 * play/pause/next/previous on the lock screen and in the Android notification.
 * It uses expo-audio's native AudioPlaylist rather than a single player that
 * JavaScript swaps tracks into: the playlist advances natively, so the queue
 * continues even while JavaScript is paused in the background.
 *
 * Background audio is switched on only while this screen is open; leaving it
 * stops playback and puts the app back into foreground-only, mix-with-others
 * audio. Needs a development or store build: Expo Go doesn't support it fully.
 */

import { setAudioModeAsync, useAudioPlaylist, useAudioPlaylistStatus, type AudioMetadata, type AudioPlaylist } from 'expo-audio';
import { router } from 'expo-router';
import { useSQLiteContext, type SQLiteDatabase } from 'expo-sqlite';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';

import { formatDuration, formatRelativeAge } from '@/core/labels';
import { formatMusicalDetails } from '@/core/musical-details';
import { getAllFragmentsAsync } from '@/data/fragment-repository';
import { getAllTakesAsync } from '@/data/take-repository';
import { buildListenQueue, type ListenSource, type ListenTrack } from '@/engines/listen-queue';
import { getSinkLayer } from '@/engines/sink-engine';
import { useNowMs } from '@/hooks/use-now';
import { doesAudioFileExist, getAudioFileUri } from '@/services/audio-storage';
import { AppButton } from '@/ui/components/app-button';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SINK_LAYER_NAMES, SPACING } from '@/ui/theme';

/** Tabs, in display order. */
const LISTEN_SOURCES: { source: ListenSource; label: string }[] = [
  { source: 'workbench', label: 'Workbench' },
  { source: 'recent', label: 'Last 3 days' },
  { source: 'shuffle', label: 'Shuffle' },
];

/** What each source says when it has nothing to play. */
const EMPTY_MESSAGES: Record<ListenSource, string> = {
  workbench: 'No recordings on the Workbench. Rescue an idea when it comes back and it plays here.',
  recent: 'Nothing recorded in the last three days.',
  shuffle: 'No recordings in the sink yet.',
};

/** How many upcoming tracks to list (not used for Shuffle, which keeps the list hidden). */
const UP_NEXT_COUNT = 5;

/** "Previous" restarts the current track instead when it has played longer than this. */
const RESTART_THRESHOLD_SECONDS = 3;

/** Loads everything and builds the queue for a source, keeping only tracks whose file exists. */
async function loadQueueAsync(database: SQLiteDatabase, source: ListenSource): Promise<ListenTrack[]> {
  const [fragments, takes] = await Promise.all([getAllFragmentsAsync(database), getAllTakesAsync(database)]);
  return buildListenQueue(source, fragments, takes, Date.now(), Math.random).filter((track) => doesAudioFileExist(track.audioPath));
}

/** What the lock screen and notification show for a track. */
function getLockScreenMetadata(track: ListenTrack, sourceLabel: string): AudioMetadata {
  const title = track.fragment.title ?? 'Untitled';
  return { title: track.takeName ? `${title} · ${track.takeName}` : title, artist: 'Sediment', albumTitle: sourceLabel };
}

export default function ListenScreen() {
  const database = useSQLiteContext();
  const nowMs = useNowMs();
  const [source, setSource] = useState<ListenSource>('workbench');
  const [queue, setQueue] = useState<ListenTrack[] | null>(null);
  const [hasClaimedLockScreen, setHasClaimedLockScreen] = useState(false);
  const [trackWidth, setTrackWidth] = useState(0);

  const playlist = useAudioPlaylist({ loop: 'none' });
  const playerStatus = useAudioPlaylistStatus(playlist);
  const queueLength = queue?.length ?? 0;
  // The playlist owns the position; clamp in case its status lags a queue swap by one update.
  const trackIndex = queueLength > 0 ? Math.min(Math.max(playerStatus.currentIndex, 0), queueLength - 1) : 0;
  const currentTrack = queue?.[trackIndex] ?? null;
  const sourceLabel = LISTEN_SOURCES.find((tab) => tab.source === source)?.label ?? 'Listen';

  // Background audio only while this screen is open.
  useEffect(() => {
    void setAudioModeAsync({
      playsInSilentMode: true,
      allowsRecording: false,
      shouldPlayInBackground: true,
      // Lock-screen controls need exclusive audio focus.
      interruptionMode: 'doNotMix',
    });
    return () => {
      void setAudioModeAsync({
        playsInSilentMode: true,
        allowsRecording: false,
        shouldPlayInBackground: false,
        interruptionMode: 'mixWithOthers',
      });
    };
  }, []);

  // Clear the lock screen when leaving (the hook then releases the playlist itself).
  useEffect(() => () => clearLockScreen(playlist), [playlist]);

  // (Re)build the queue whenever the source changes.
  useEffect(() => {
    let isCancelled = false;
    loadQueueAsync(database, source)
      .then((loadedQueue) => {
        if (isCancelled) return;
        loadQueueIntoPlaylist(playlist, loadedQueue);
        setQueue(loadedQueue);
      })
      .catch((caughtError: unknown) => {
        console.warn('[listen] could not build queue:', caughtError);
        if (!isCancelled) setQueue([]);
      });
    return () => {
      isCancelled = true;
    };
  }, [database, playlist, source]);

  // Keep the lock screen's title in step with the current track.
  const currentTrackId = currentTrack?.trackId ?? null;
  useEffect(() => {
    if (!hasClaimedLockScreen || !currentTrack) return;
    updateLockScreen(playlist, getLockScreenMetadata(currentTrack, sourceLabel));
    // currentTrack is identified by currentTrackId; the object itself changes identity on every queue load.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playlist, hasClaimedLockScreen, currentTrackId, sourceLabel]);

  const isAtEndOfQueue =
    trackIndex === queueLength - 1 && !playerStatus.playing && playerStatus.duration > 0 && playerStatus.currentTime >= playerStatus.duration - 0.3;

  const togglePlayback = () => {
    if (!currentTrack) return;
    if (playerStatus.playing) {
      playlist.pause();
      return;
    }
    if (!hasClaimedLockScreen) {
      // The first play hands the lock screen and notification controls to this playlist.
      claimLockScreen(playlist, getLockScreenMetadata(currentTrack, sourceLabel));
      setHasClaimedLockScreen(true);
    }
    if (isAtEndOfQueue) {
      // Finished: start the queue again from the top.
      playlist.skipTo(0);
      void playlist.seekTo(0);
    }
    playlist.play();
  };

  const skipTo = (nextIndex: number) => {
    if (nextIndex < 0 || nextIndex >= queueLength) return;
    playlist.skipTo(nextIndex);
  };

  const goBack = () => {
    // Like most players: past a few seconds, "previous" restarts the current track.
    if (playerStatus.currentTime > RESTART_THRESHOLD_SECONDS || trackIndex === 0) {
      void playlist.seekTo(0);
      return;
    }
    playlist.previous();
  };

  const durationSeconds = playerStatus.duration || (currentTrack?.durationMs ? currentTrack.durationMs / 1000 : 0);
  const progressRatio = durationSeconds > 0 ? Math.min(1, playerStatus.currentTime / durationSeconds) : 0;

  const seekToTouch = (event: GestureResponderEvent) => {
    if (trackWidth <= 0 || durationSeconds <= 0) return;
    void playlist.seekTo(Math.min(1, Math.max(0, event.nativeEvent.locationX / trackWidth)) * durationSeconds);
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <View style={styles.tabs} accessibilityRole="tablist">
        {LISTEN_SOURCES.map((tab) => (
          <Pressable
            key={tab.source}
            accessibilityRole="tab"
            accessibilityState={{ selected: source === tab.source }}
            onPress={() => setSource(tab.source)}
            style={[styles.tab, source === tab.source && styles.tabActive]}
          >
            <Text style={[styles.tabLabel, source === tab.source && styles.tabLabelActive]}>{tab.label}</Text>
          </Pressable>
        ))}
      </View>

      {queue !== null && queue.length === 0 && <Text style={styles.emptyText}>{EMPTY_MESSAGES[source]}</Text>}

      {currentTrack && (
        <>
          <View style={styles.nowPlaying}>
            <Text style={styles.position}>
              {source === 'shuffle'
                ? `From the ${SINK_LAYER_NAMES[getSinkLayer(currentTrack.fragment.createdAt, nowMs)].toLowerCase()} · ${formatRelativeAge(currentTrack.fragment.createdAt, nowMs)}`
                : `${trackIndex + 1} / ${queue?.length ?? 0}`}
            </Text>
            <Text style={styles.title} numberOfLines={2}>
              {currentTrack.fragment.title ?? 'Untitled'}
            </Text>
            {(currentTrack.takeName || formatMusicalDetails(currentTrack.fragment.musicalKey, currentTrack.fragment.tempoBpm)) && (
              <Text style={styles.subtitle}>
                {[currentTrack.takeName, formatMusicalDetails(currentTrack.fragment.musicalKey, currentTrack.fragment.tempoBpm)]
                  .filter(Boolean)
                  .join(' · ')}
              </Text>
            )}
          </View>

          <Pressable
            style={styles.trackHitArea}
            onPress={seekToTouch}
            onLayout={(event: LayoutChangeEvent) => setTrackWidth(event.nativeEvent.layout.width)}
            accessibilityLabel="Playback position"
            accessibilityHint="Tap to jump to a point in the recording"
          >
            <View style={styles.track}>
              <View style={[styles.trackFill, { width: `${progressRatio * 100}%` }]} />
            </View>
          </Pressable>
          <View style={styles.timeRow}>
            <Text style={styles.timeText}>{formatDuration(playerStatus.currentTime * 1000)}</Text>
            <Text style={styles.timeText}>{formatDuration(durationSeconds * 1000)}</Text>
          </View>

          <View style={styles.controls}>
            <Pressable accessibilityRole="button" accessibilityLabel="Previous" onPress={goBack} hitSlop={12} style={styles.skipButton}>
              <SkipIcon direction="back" />
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={playerStatus.playing ? 'Pause' : 'Play'}
              onPress={togglePlayback}
              style={({ pressed }) => [styles.playButton, pressed && styles.pressed]}
            >
              {playerStatus.playing ? <PauseIcon /> : <PlayIcon />}
            </Pressable>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel="Next"
              onPress={() => skipTo(trackIndex + 1)}
              disabled={trackIndex + 1 >= (queue?.length ?? 0)}
              hitSlop={12}
              style={[styles.skipButton, trackIndex + 1 >= (queue?.length ?? 0) && styles.disabled]}
            >
              <SkipIcon direction="forward" />
            </Pressable>
          </View>

          <AppButton
            label="Open idea"
            variant="ghost"
            onPress={() => router.push({ pathname: '/fragment/[fragmentId]', params: { fragmentId: currentTrack.fragment.id } })}
          />

          {currentTrack.fragment.body && (
            <View style={styles.lyricsBlock}>
              <Text style={styles.sectionHeading}>Lyrics</Text>
              <Text style={styles.lyrics} selectable>
                {currentTrack.fragment.body}
              </Text>
            </View>
          )}

          {source !== 'shuffle' && queue && trackIndex + 1 < queue.length && (
            <View style={styles.upNext}>
              <Text style={styles.sectionHeading}>Up next</Text>
              {queue.slice(trackIndex + 1, trackIndex + 1 + UP_NEXT_COUNT).map((track, offset) => (
                <Pressable
                  key={track.trackId}
                  accessibilityRole="button"
                  onPress={() => skipTo(trackIndex + 1 + offset)}
                  style={({ pressed }) => [styles.upNextRow, pressed && styles.pressed]}
                >
                  <Text style={styles.upNextDuration}>{track.durationMs !== null ? formatDuration(track.durationMs) : '–:––'}</Text>
                  <Text style={styles.upNextTitle} numberOfLines={1}>
                    {track.fragment.title ?? 'Untitled'}
                    {track.takeName ? ` · ${track.takeName}` : ''}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
          {source === 'shuffle' && queue && (
            <Text style={styles.emptyText}>
              {queue.length - trackIndex - 1 > 0 ? `${queue.length - trackIndex - 1} more to come.` : 'Last one.'}
            </Text>
          )}
        </>
      )}
    </ScrollView>
  );
}

/** Replaces the playlist's tracks with a new queue, positioned at the first track. */
function loadQueueIntoPlaylist(playlist: AudioPlaylist, queue: readonly ListenTrack[]): void {
  playlist.pause();
  playlist.clear();
  for (const track of queue) playlist.add({ uri: getAudioFileUri(track.audioPath) });
  if (queue.length > 0) playlist.skipTo(0);
}

/**
 * Lock-screen helpers. Wrapped because Expo Go lacks parts of the native media
 * session; there the screen still plays, just without lock-screen controls.
 */
function claimLockScreen(playlist: AudioPlaylist, metadata: AudioMetadata): void {
  try {
    playlist.setActiveForLockScreen(true, metadata, {
      showNextTrack: true,
      showPreviousTrack: true,
      showSeekForward: false,
      showSeekBackward: false,
    });
  } catch (caughtError) {
    console.warn('[listen] lock-screen controls unavailable:', caughtError);
  }
}

/** Updates the lock-screen title. See claimLockScreen. */
function updateLockScreen(playlist: AudioPlaylist, metadata: AudioMetadata): void {
  try {
    playlist.updateLockScreenMetadata(metadata);
  } catch (caughtError) {
    console.warn('[listen] lock-screen update failed:', caughtError);
  }
}

/** Removes this playlist from the lock screen. See claimLockScreen. */
function clearLockScreen(playlist: AudioPlaylist): void {
  try {
    playlist.clearLockScreenControls();
  } catch {
    // Already gone, or not supported (Expo Go).
  }
}

/** Play triangle. */
function PlayIcon() {
  return <View style={styles.playTriangle} />;
}

/** Pause bars. */
function PauseIcon() {
  return (
    <View style={styles.pauseIcon}>
      <View style={styles.pauseBar} />
      <View style={styles.pauseBar} />
    </View>
  );
}

/** A bar plus a triangle, pointing back or forward. */
function SkipIcon({ direction }: { direction: 'back' | 'forward' }) {
  return (
    <View style={[styles.skipIcon, direction === 'back' && styles.mirrored]}>
      <View style={styles.skipTriangle} />
      <View style={styles.skipBar} />
    </View>
  );
}

const PLAY_BUTTON_SIZE = 68;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl },
  tabs: { flexDirection: 'row', borderWidth: HAIRLINE_WIDTH, borderColor: COLORS.border, borderRadius: RADIUS.md, overflow: 'hidden' },
  tab: { flex: 1, paddingVertical: SPACING.sm, alignItems: 'center' },
  tabActive: { backgroundColor: COLORS.surfaceRaised },
  tabLabel: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption + 1 },
  tabLabelActive: { color: COLORS.textPrimary, fontWeight: '600' },
  emptyText: { color: COLORS.textMuted, fontSize: FONT_SIZE.body, lineHeight: 22 },
  nowPlaying: { gap: SPACING.xs, marginTop: SPACING.lg },
  position: { color: COLORS.accent, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  title: { color: COLORS.textPrimary, fontSize: FONT_SIZE.title + 2, fontWeight: '700' },
  subtitle: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, fontFamily: FONT_FAMILY.mono },
  trackHitArea: { paddingVertical: SPACING.md, marginTop: SPACING.sm },
  track: { height: 3, borderRadius: 2, backgroundColor: COLORS.surfaceRaised, overflow: 'hidden' },
  trackFill: { height: 3, backgroundColor: COLORS.accent },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -SPACING.sm },
  timeText: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  controls: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.xl, marginVertical: SPACING.md },
  skipButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  disabled: { opacity: 0.3 },
  playButton: {
    width: PLAY_BUTTON_SIZE,
    height: PLAY_BUTTON_SIZE,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.7 },
  playTriangle: {
    width: 0,
    height: 0,
    marginLeft: 5,
    borderTopWidth: 12,
    borderBottomWidth: 12,
    borderLeftWidth: 20,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftColor: COLORS.onAccent,
  },
  pauseIcon: { flexDirection: 'row', gap: 6 },
  pauseBar: { width: 6, height: 22, borderRadius: 1, backgroundColor: COLORS.onAccent },
  skipIcon: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  mirrored: { transform: [{ scaleX: -1 }] },
  skipTriangle: {
    width: 0,
    height: 0,
    borderTopWidth: 8,
    borderBottomWidth: 8,
    borderLeftWidth: 13,
    borderTopColor: 'transparent',
    borderBottomColor: 'transparent',
    borderLeftColor: COLORS.textPrimary,
  },
  skipBar: { width: 3, height: 16, backgroundColor: COLORS.textPrimary },
  sectionHeading: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontWeight: '600' },
  lyricsBlock: { gap: SPACING.sm, marginTop: SPACING.md },
  lyrics: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, lineHeight: 28 },
  upNext: { marginTop: SPACING.md, gap: SPACING.xs },
  upNextRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderBottomWidth: HAIRLINE_WIDTH,
    borderBottomColor: COLORS.border,
  },
  upNextDuration: { color: COLORS.accent, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono, width: 44 },
  upNextTitle: { flex: 1, color: COLORS.textPrimary, fontSize: FONT_SIZE.body },
});
