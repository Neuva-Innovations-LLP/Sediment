/**
 * ui/components/audio-player-bar.tsx
 *
 * Play/pause button + progress bar + time for one fragment's recording.
 * Uses expo-audio's useAudioPlayer, which releases the player automatically
 * when the component unmounts.
 *
 * With `hasPracticeControls`, a second row adds the two things a musician
 * needs to work a part out from an old hum:
 * - Speed: 1× → 0.75× → 0.5×, pitch preserved so the key stays right.
 * - Loop: repeat the recording until stopped.
 *
 * The bar can also be scrubbed: tap anywhere on the track to jump there.
 *
 * On first play it takes over the lock-screen / notification controls, which
 * is also what keeps it playing when the app goes to the background.
 *
 * It never fails silently: if the file is missing, or the player reports a
 * decode error, it shows a short message instead of a dead play button.
 */

import { useAudioPlayer, useAudioPlayerStatus, type AudioPlayer } from 'expo-audio';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';

import { formatDuration } from '@/core/labels';
import { claimLockScreen, releaseLockScreen } from '@/services/audio-session';
import { doesAudioFileExist, getAudioFileUri } from '@/services/audio-storage';
import { PauseIcon, PlayIcon } from '@/ui/components/transport-icons';
import { COLORS, FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

/** Playback speeds offered, in the order the Speed button cycles through them. */
const PLAYBACK_RATES = [1, 0.75, 0.5] as const;

interface AudioPlayerBarProps {
  /** Relative audio path as stored in the database. */
  audioPath: string;
  /** Known duration in ms, shown before the player has loaded (optional). */
  knownDurationMs?: number | null;
  /** Called the first time playback starts (to mark the fragment as touched). */
  onFirstPlay?: () => void;
  /** Shows the speed and loop row. Off on resurface cards, where the decision matters more. */
  hasPracticeControls?: boolean;
  /** Title shown on the lock screen while this recording plays. */
  lockScreenTitle?: string;
  /** Starts playing as soon as the file loads (playlists). */
  shouldAutoPlay?: boolean;
  /** Called when playback reaches the end (playlists use this to advance). */
  onEnded?: () => void;
}

/** Compact audio player for a fragment. */
export function AudioPlayerBar(props: AudioPlayerBarProps) {
  // Checked once per path: a missing file can't be fixed by re-rendering.
  const [isFileMissing] = useState(() => !doesAudioFileExist(props.audioPath));
  if (isFileMissing) {
    return <PlayerMessage text="The recording file is missing." />;
  }
  return <LoadedPlayer {...props} />;
}

/** The actual player; only mounted when the file exists. */
function LoadedPlayer({
  audioPath,
  knownDurationMs,
  onFirstPlay,
  hasPracticeControls = false,
  lockScreenTitle,
  shouldAutoPlay = false,
  onEnded,
}: AudioPlayerBarProps) {
  const player = useAudioPlayer({ uri: getAudioFileUri(audioPath) });
  const playerStatus = useAudioPlayerStatus(player);
  const [hasPlayed, setHasPlayed] = useState(false);
  const [rateIndex, setRateIndex] = useState(0);
  const [isLooping, setIsLooping] = useState(false);
  const [trackWidth, setTrackWidth] = useState(0);

  // Give the lock screen back when this player goes away.
  useEffect(() => () => releaseLockScreen(player), [player]);

  // Playlists: start once loaded, and report the end so the next item can play.
  const isLoaded = playerStatus.isLoaded;
  useEffect(() => {
    if (!shouldAutoPlay || !isLoaded) return;
    claimLockScreen(player, { title: lockScreenTitle ?? 'Recording', artist: 'Sediment' });
    player.play();
    // Only on load; later title changes must not restart playback.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shouldAutoPlay, isLoaded, player]);
  const didJustFinish = playerStatus.didJustFinish;
  useEffect(() => {
    if (didJustFinish) onEnded?.();
  }, [didJustFinish, onEnded]);

  // Surface decode errors in the dev terminal too, so bug reports have the real reason.
  useEffect(() => {
    if (playerStatus.error) console.warn(`[player] ${audioPath}: ${playerStatus.error}`);
  }, [audioPath, playerStatus.error]);

  if (playerStatus.error) {
    return <PlayerMessage text="This phone can’t play this recording." />;
  }

  const durationSeconds = playerStatus.duration || (knownDurationMs ? knownDurationMs / 1000 : 0);
  const progressRatio = durationSeconds > 0 ? Math.min(1, playerStatus.currentTime / durationSeconds) : 0;

  const togglePlayback = () => {
    if (playerStatus.playing) {
      player.pause();
      return;
    }
    // At the end of the clip, start again from the beginning.
    if (playerStatus.didJustFinish || (durationSeconds > 0 && playerStatus.currentTime >= durationSeconds - 0.05)) {
      void player.seekTo(0);
    }
    if (!hasPlayed) {
      setHasPlayed(true);
      onFirstPlay?.();
    }
    // Every play re-claims the controls, in case another player took them meanwhile.
    claimLockScreen(player, { title: lockScreenTitle ?? 'Recording', artist: 'Sediment' });
    player.play();
  };

  const cycleRate = () => {
    const nextRateIndex = (rateIndex + 1) % PLAYBACK_RATES.length;
    setRateIndex(nextRateIndex);
    applyPlaybackRate(player, PLAYBACK_RATES[nextRateIndex]);
  };

  const toggleLoop = () => {
    const nextIsLooping = !isLooping;
    setIsLooping(nextIsLooping);
    applyLooping(player, nextIsLooping);
  };

  const seekToTouch = (event: GestureResponderEvent) => {
    if (trackWidth <= 0 || durationSeconds <= 0) return;
    const touchRatio = Math.min(1, Math.max(0, event.nativeEvent.locationX / trackWidth));
    void player.seekTo(touchRatio * durationSeconds);
  };

  return (
    <View style={styles.wrapper}>
      <View style={styles.mainRow}>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={playerStatus.playing ? 'Pause' : 'Play'}
          onPress={togglePlayback}
          disabled={!playerStatus.isLoaded}
          hitSlop={8}
          style={({ pressed }) => [styles.playButton, pressed && styles.pressed, !playerStatus.isLoaded && styles.loading]}
        >
          {playerStatus.playing ? <PauseIcon /> : <PlayIcon />}
        </Pressable>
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
        <Text style={styles.timeText}>
          {playerStatus.isLoaded
            ? `${formatDuration(playerStatus.currentTime * 1000)} / ${formatDuration(durationSeconds * 1000)}`
            : '–:–– / –:––'}
        </Text>
      </View>

      {hasPracticeControls && (
        <View style={styles.practiceRow}>
          <ToggleChip
            label={`Speed ${PLAYBACK_RATES[rateIndex]}×`}
            isActive={rateIndex !== 0}
            onPress={cycleRate}
            accessibilityHint="Changes playback speed without changing pitch"
          />
          <ToggleChip label="Loop" isActive={isLooping} onPress={toggleLoop} accessibilityHint="Repeats the recording" />
        </View>
      )}
    </View>
  );
}

/**
 * expo-audio exposes speed and looping as writable properties on the native
 * player object. These writes live outside the component so React's rules
 * (no mutating hook results during render) are clearly respected: they only
 * ever run from a tap handler.
 */
function applyPlaybackRate(player: AudioPlayer, playbackRate: number): void {
  // Keep the pitch: slowed-down audio in the wrong key is useless for working out a part.
  player.shouldCorrectPitch = true;
  player.setPlaybackRate(playbackRate, 'high');
}

/** Turns looping on or off. See applyPlaybackRate. */
function applyLooping(player: AudioPlayer, isLooping: boolean): void {
  player.loop = isLooping;
}

/** A small on/off control for the practice row. */
function ToggleChip({
  label,
  isActive,
  onPress,
  accessibilityHint,
}: {
  label: string;
  isActive: boolean;
  onPress: () => void;
  accessibilityHint: string;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: isActive }}
      accessibilityHint={accessibilityHint}
      onPress={onPress}
      style={({ pressed }) => [styles.chip, isActive && styles.chipActive, pressed && styles.pressed]}
    >
      <Text style={[styles.chipLabel, isActive && styles.chipLabelActive]}>{label}</Text>
    </Pressable>
  );
}

/** A one-line notice shown in place of the player. */
function PlayerMessage({ text }: { text: string }) {
  return (
    <View style={styles.messageBox}>
      <Text style={styles.messageText}>{text}</Text>
    </View>
  );
}

const PLAY_BUTTON_SIZE = 44;

const styles = StyleSheet.create({
  wrapper: { gap: SPACING.sm },
  mainRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md },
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
  track: { height: 3, borderRadius: 2, backgroundColor: COLORS.surfaceRaised, overflow: 'hidden' },
  trackFill: { height: 3, backgroundColor: COLORS.accent },
  timeText: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono, minWidth: 84, textAlign: 'right' },
  practiceRow: { flexDirection: 'row', gap: SPACING.sm, paddingLeft: PLAY_BUTTON_SIZE + SPACING.md },
  chip: {
    paddingVertical: 6,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  chipActive: { borderColor: COLORS.accent, backgroundColor: COLORS.surfaceRaised },
  chipLabel: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  chipLabelActive: { color: COLORS.accent },
  messageBox: { padding: SPACING.sm, borderRadius: RADIUS.sm, backgroundColor: COLORS.surfaceRaised },
  messageText: { color: COLORS.release, fontSize: FONT_SIZE.caption },
});
