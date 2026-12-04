/**
 * ui/components/audio-player-bar.tsx
 *
 * Play/pause button + progress bar + time for one fragment's recording.
 * Uses expo-audio's useAudioPlayer, which releases the player automatically
 * when the component unmounts.
 *
 * It never fails silently: if the file is missing, or the player reports a
 * decode error, it shows a short message instead of a dead play button.
 */

import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDuration } from '@/core/labels';
import { doesAudioFileExist, getAudioFileUri } from '@/services/audio-storage';
import { COLORS, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

interface AudioPlayerBarProps {
  /** Relative audio path as stored in the database. */
  audioPath: string;
  /** Known duration in ms, shown before the player has loaded (optional). */
  knownDurationMs?: number | null;
  /** Called the first time playback starts (to mark the fragment as touched). */
  onFirstPlay?: () => void;
}

/** Compact audio player for a fragment. */
export function AudioPlayerBar({ audioPath, knownDurationMs, onFirstPlay }: AudioPlayerBarProps) {
  // Checked once per path: a missing file can't be fixed by re-rendering.
  const [isFileMissing] = useState(() => !doesAudioFileExist(audioPath));
  if (isFileMissing) {
    return <PlayerMessage text="The recording file for this idea is missing." />;
  }
  return <LoadedPlayer audioPath={audioPath} knownDurationMs={knownDurationMs} onFirstPlay={onFirstPlay} />;
}

/** The actual player; only mounted when the file exists. */
function LoadedPlayer({ audioPath, knownDurationMs, onFirstPlay }: AudioPlayerBarProps) {
  const player = useAudioPlayer({ uri: getAudioFileUri(audioPath) });
  const playerStatus = useAudioPlayerStatus(player);
  const [hasPlayed, setHasPlayed] = useState(false);

  // Surface decode errors in the dev terminal too, so bug reports have the real reason.
  useEffect(() => {
    if (playerStatus.error) console.warn(`[player] ${audioPath}: ${playerStatus.error}`);
  }, [audioPath, playerStatus.error]);

  if (playerStatus.error) {
    return <PlayerMessage text="This recording can’t be played on this phone." />;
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
    player.play();
  };

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={playerStatus.playing ? 'Pause' : 'Play'}
        onPress={togglePlayback}
        disabled={!playerStatus.isLoaded}
        style={({ pressed }) => [styles.playButton, pressed && styles.pressed, !playerStatus.isLoaded && styles.loading]}
      >
        <Text style={styles.playIcon}>{playerStatus.playing ? '❚❚' : '▶'}</Text>
      </Pressable>
      <View style={styles.track}>
        <View style={[styles.trackFill, { width: `${progressRatio * 100}%` }]} />
      </View>
      <Text style={styles.timeText}>
        {playerStatus.isLoaded
          ? `${formatDuration(playerStatus.currentTime * 1000)} / ${formatDuration(durationSeconds * 1000)}`
          : 'Loading…'}
      </Text>
    </View>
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

const styles = StyleSheet.create({
  container: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  playButton: {
    width: 44,
    height: 44,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.75 },
  loading: { opacity: 0.4 },
  playIcon: { color: COLORS.onAccent, fontSize: FONT_SIZE.body, fontWeight: '700' },
  track: { flex: 1, height: 4, borderRadius: 2, backgroundColor: COLORS.surfaceRaised, overflow: 'hidden' },
  trackFill: { height: 4, backgroundColor: COLORS.accent },
  timeText: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption, minWidth: 72, textAlign: 'right' },
  messageBox: { padding: SPACING.sm, borderRadius: RADIUS.sm, backgroundColor: COLORS.surfaceRaised },
  messageText: { color: COLORS.release, fontSize: FONT_SIZE.caption },
});
