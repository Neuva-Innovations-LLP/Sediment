/**
 * app/stems/[fragmentId].tsx
 *
 * The stem mixer: plays an idea's separate tracks (vocals, guitar, drums… as
 * exported from a DAW) together, with Mute and Solo on each and one shared
 * transport. Lets a musician hear just the vocal, or play along with
 * everything but their own part.
 *
 * One player per track. The longest track is the master: the transport and
 * position follow it, and every second the others are nudged back into line
 * if they have drifted (see engines/stem-mix.ts).
 */

import { createAudioPlayer, useAudioPlayerStatus, type AudioPlayer } from 'expo-audio';
import { Stack, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';

import { formatDuration } from '@/core/labels';
import type { Take } from '@/core/types';
import { getFragmentAsync } from '@/data/fragment-repository';
import { getTakesForFragmentAsync } from '@/data/take-repository';
import { getStemVolumes, shouldResyncStem, STEM_SYNC_INTERVAL_MS, type StemChannel } from '@/engines/stem-mix';
import { useFocusData } from '@/hooks/use-focus-data';
import { claimLockScreen, releaseLockScreen } from '@/services/audio-session';
import { getAudioFileUri } from '@/services/audio-storage';
import { Icon } from '@/ui/icons';
import { LockableScrollView } from '@/ui/components/lockable-scroll-view';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SPACING } from '@/ui/theme';

/** One loaded track: its take row and its player. */
interface MixerTrack {
  stem: Take;
  player: AudioPlayer;
}

export default function StemMixerScreen() {
  const database = useSQLiteContext();
  const { fragmentId } = useLocalSearchParams<{ fragmentId: string }>();
  const loadAsync = useCallback(async () => {
    const fragment = await getFragmentAsync(database, fragmentId);
    const stems = (await getTakesForFragmentAsync(database, fragmentId)).filter((take) => take.kind === 'stem');
    return { title: fragment?.title ?? 'Idea', stems };
  }, [database, fragmentId]);
  const { data } = useFocusData(loadAsync);

  if (!data) return <View style={styles.screen} />;
  if (data.stems.length === 0) {
    return (
      <View style={[styles.screen, styles.content]}>
        <Stack.Screen options={{ title: 'Stems' }} />
        <Text style={styles.hint}>This idea has no stems yet. Add them from the idea’s page.</Text>
      </View>
    );
  }
  // Keyed by the track list so adding or removing a stem rebuilds the players.
  const stemKey = data.stems.map((stem) => stem.id).join(',');
  return <MixerLoader key={stemKey} title={data.title} stems={data.stems} />;
}

/**
 * Creates one player per stem when the screen opens and releases them all when
 * it closes. Players are made in the state initializer (once per mount; the
 * parent's key changes if the track list really changes) and released in the
 * effect cleanup. The app doesn't run under React StrictMode, so the cleanup
 * only runs on a real unmount.
 */
function MixerLoader({ title, stems }: { title: string; stems: Take[] }) {
  const [tracks] = useState<MixerTrack[]>(() =>
    stems.map((stem) => ({ stem, player: createAudioPlayer({ uri: getAudioFileUri(stem.audioPath) }) }))
  );

  useEffect(
    () => () => {
      for (const track of tracks) {
        releaseLockScreen(track.player);
        track.player.pause();
        track.player.remove();
      }
    },
    [tracks]
  );

  return <MixerDesk title={title} tracks={tracks} />;
}

/** Index of the longest track, which drives the transport. */
function getMasterIndex(tracks: readonly MixerTrack[]): number {
  let masterIndex = 0;
  tracks.forEach((track, index) => {
    if ((track.stem.durationMs ?? 0) > (tracks[masterIndex].stem.durationMs ?? 0)) masterIndex = index;
  });
  return masterIndex;
}

/** The mixer UI. `tracks` never changes while mounted. */
function MixerDesk({ title, tracks }: { title: string; tracks: MixerTrack[] }) {
  const [masterIndex] = useState(() => getMasterIndex(tracks));
  const masterPlayer = tracks[masterIndex].player;
  const masterStatus = useAudioPlayerStatus(masterPlayer);
  const [channels, setChannels] = useState<StemChannel[]>(() =>
    tracks.map((track) => ({ stemId: track.stem.id, isMuted: false, isSoloed: false, level: 1 }))
  );
  const [trackWidth, setTrackWidth] = useState(0);

  // Apply mute/solo whenever it changes.
  useEffect(() => {
    const volumes = getStemVolumes(channels);
    for (const track of tracks) applyVolume(track.player, volumes.get(track.stem.id) ?? 1);
  }, [channels, tracks]);

  // While playing, pull drifting tracks back to the master's position.
  const isPlaying = masterStatus.playing;
  useEffect(() => {
    if (!isPlaying) return;
    const intervalId = setInterval(() => {
      const masterPositionMs = masterPlayer.currentTime * 1000;
      for (const track of tracks) {
        if (track.player === masterPlayer) continue;
        if (shouldResyncStem(masterPositionMs, track.player.currentTime * 1000, track.stem.durationMs)) {
          void track.player.seekTo(masterPlayer.currentTime);
        }
      }
    }, STEM_SYNC_INTERVAL_MS);
    return () => clearInterval(intervalId);
  }, [isPlaying, masterPlayer, tracks]);

  const durationSeconds = masterStatus.duration || (tracks[masterIndex].stem.durationMs ?? 0) / 1000;
  const progressRatio = durationSeconds > 0 ? Math.min(1, masterStatus.currentTime / durationSeconds) : 0;

  const seekAllAsync = async (positionSeconds: number) => {
    await Promise.all(tracks.map((track) => track.player.seekTo(positionSeconds)));
  };

  const togglePlayback = async () => {
    if (isPlaying) {
      for (const track of tracks) track.player.pause();
      return;
    }
    const isAtEnd = masterStatus.didJustFinish || (durationSeconds > 0 && masterStatus.currentTime >= durationSeconds - 0.05);
    // Line every track up before starting so they begin together.
    await seekAllAsync(isAtEnd ? 0 : masterStatus.currentTime);
    claimLockScreen(masterPlayer, { title: `${title} · stems`, artist: 'Sediment' });
    for (const track of tracks) track.player.play();
  };

  const seekToTouch = (event: GestureResponderEvent) => {
    if (trackWidth <= 0 || durationSeconds <= 0) return;
    const touchRatio = Math.min(1, Math.max(0, event.nativeEvent.locationX / trackWidth));
    void seekAllAsync(touchRatio * durationSeconds);
  };

  const updateChannel = (stemId: string, changes: Partial<StemChannel>) => {
    setChannels((currentChannels) => currentChannels.map((channel) => (channel.stemId === stemId ? { ...channel, ...changes } : channel)));
  };

  const hasSolo = channels.some((channel) => channel.isSoloed);
  const resetMix = () => setChannels((currentChannels) => currentChannels.map((channel) => ({ ...channel, isMuted: false, isSoloed: false })));

  return (
    <View style={styles.screen}>
      <Stack.Screen options={{ title: 'Stems' }} />
      <View style={styles.transport}>
        <Text style={styles.songTitle} numberOfLines={1}>
          {title}
        </Text>
        <View style={styles.transportRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
            onPress={togglePlayback}
            disabled={!masterStatus.isLoaded}
            hitSlop={8}
            style={({ pressed }) => [styles.playButton, pressed && styles.pressed, !masterStatus.isLoaded && styles.loading]}
          >
            <Icon name={isPlaying ? 'pause' : 'play'} size={24} color={COLORS.onAccent} />
          </Pressable>
          <Pressable
            style={styles.trackHitArea}
            onPress={seekToTouch}
            onLayout={(event: LayoutChangeEvent) => setTrackWidth(event.nativeEvent.layout.width)}
            accessibilityLabel="Playback position"
            accessibilityHint="Tap to jump to a point in the song"
          >
            <View style={styles.progressTrack}>
              <View style={[styles.progressFill, { width: `${progressRatio * 100}%` }]} />
            </View>
          </Pressable>
          <Text style={styles.timeText}>
            {formatDuration(masterStatus.currentTime * 1000)} / {formatDuration(durationSeconds * 1000)}
          </Text>
        </View>
      </View>

      <LockableScrollView contentContainerStyle={styles.content}>
        <View style={styles.channelList}>
          {tracks.map((track, trackIndex) => {
            const channel = channels[trackIndex];
            const isAudible = hasSolo ? channel.isSoloed : !channel.isMuted;
            return (
              <View key={track.stem.id} style={styles.channelRow}>
                <View style={[styles.signalMark, isAudible && styles.signalMarkOn]} />
                <Text style={[styles.channelName, !isAudible && styles.channelNameOff]} numberOfLines={1}>
                  {track.stem.label ?? `Track ${trackIndex + 1}`}
                </Text>
                <ChannelButton
                  label="M"
                  accessibilityLabel={`Mute ${track.stem.label ?? 'track'}`}
                  isActive={channel.isMuted}
                  activeColor={COLORS.release}
                  onPress={() => updateChannel(channel.stemId, { isMuted: !channel.isMuted })}
                />
                <ChannelButton
                  label="S"
                  accessibilityLabel={`Solo ${track.stem.label ?? 'track'}`}
                  isActive={channel.isSoloed}
                  activeColor={COLORS.accent}
                  onPress={() => updateChannel(channel.stemId, { isSoloed: !channel.isSoloed })}
                />
              </View>
            );
          })}
        </View>
        <Pressable accessibilityRole="button" onPress={resetMix} hitSlop={8}>
          <Text style={styles.resetLabel}>Unmute all</Text>
        </Pressable>
        <Text style={styles.hint}>
          M mutes a track. S solos it: only soloed tracks are heard. Export each track from your DAW at the same
          length, starting at the same point, so they stay in time.
        </Text>
      </LockableScrollView>
    </View>
  );
}

/** Square M / S toggle, like a mixing desk. */
function ChannelButton({
  label,
  accessibilityLabel,
  isActive,
  activeColor,
  onPress,
}: {
  label: string;
  accessibilityLabel: string;
  isActive: boolean;
  activeColor: string;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ selected: isActive }}
      onPress={onPress}
      hitSlop={4}
      style={({ pressed }) => [
        styles.channelButton,
        isActive && { backgroundColor: activeColor, borderColor: activeColor },
        pressed && styles.pressed,
      ]}
    >
      <Text style={[styles.channelButtonLabel, isActive && styles.channelButtonLabelActive]}>{label}</Text>
    </Pressable>
  );
}

/** Sets a player's volume. A plain function so React's no-mutation rule for hook values is respected. */
function applyVolume(player: AudioPlayer, volume: number): void {
  player.volume = volume;
}

const PLAY_BUTTON_SIZE = 52;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.md },
  transport: {
    padding: SPACING.lg,
    gap: SPACING.sm,
    borderBottomWidth: HAIRLINE_WIDTH,
    borderBottomColor: COLORS.border,
  },
  songTitle: { color: COLORS.textPrimary, fontSize: FONT_SIZE.title, fontWeight: '600' },
  transportRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
  playButton: {
    width: PLAY_BUTTON_SIZE,
    height: PLAY_BUTTON_SIZE,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.7 },
  loading: { opacity: 0.4 },
  trackHitArea: { flex: 1, paddingVertical: SPACING.md },
  progressTrack: { height: 3, borderRadius: 2, backgroundColor: COLORS.surfaceRaised, overflow: 'hidden' },
  progressFill: { height: 3, backgroundColor: COLORS.accent },
  timeText: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono, minWidth: 84, textAlign: 'right' },
  channelList: { borderTopWidth: HAIRLINE_WIDTH, borderTopColor: COLORS.border },
  channelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.sm + 2,
    borderBottomWidth: HAIRLINE_WIDTH,
    borderBottomColor: COLORS.border,
  },
  signalMark: { width: 3, height: 22, borderRadius: 1, backgroundColor: COLORS.surfaceRaised },
  signalMarkOn: { backgroundColor: COLORS.accent },
  channelName: { flex: 1, color: COLORS.textPrimary, fontSize: FONT_SIZE.body },
  channelNameOff: { color: COLORS.textMuted },
  channelButton: {
    width: 36,
    height: 32,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  channelButtonLabel: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono, fontWeight: '700' },
  channelButtonLabelActive: { color: COLORS.onAccent },
  resetLabel: { color: COLORS.accent, fontSize: FONT_SIZE.caption },
  hint: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, lineHeight: 18 },
});
