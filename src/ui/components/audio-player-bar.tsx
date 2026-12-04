/**
 * ui/components/audio-player-bar.tsx
 *
 * Play/pause button + progress bar + time for one fragment's recording.
 * Uses expo-audio's useAudioPlayer, which releases the player automatically
 * when the component unmounts.
 */

import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import { formatDuration } from '@/core/labels';
import { getAudioFileUri } from '@/services/audio-storage';
import { COLORS, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

interface AudioPlayerBarProps {
  /** Relative audio path as stored in the database. */
  audioPath: string;
  /** Called the first time playback starts (to mark the fragment as touched). */
  onFirstPlay?: () => void;
}

/** Compact audio player for a fragment. */
export function AudioPlayerBar({ audioPath, onFirstPlay }: AudioPlayerBarProps) {
  const player = useAudioPlayer({ uri: getAudioFileUri(audioPath) });
  const playerStatus = useAudioPlayerStatus(player);

  const durationSeconds = playerStatus.duration || 0;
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
    if (playerStatus.currentTime === 0) onFirstPlay?.();
    player.play();
  };

  return (
    <View style={styles.container}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={playerStatus.playing ? 'Pause' : 'Play'}
        onPress={togglePlayback}
        style={({ pressed }) => [styles.playButton, pressed && styles.pressed]}
      >
        <Text style={styles.playIcon}>{playerStatus.playing ? '❚❚' : '▶'}</Text>
      </Pressable>
      <View style={styles.track}>
        <View style={[styles.trackFill, { width: `${progressRatio * 100}%` }]} />
      </View>
      <Text style={styles.timeText}>
        {formatDuration(playerStatus.currentTime * 1000)} / {formatDuration(durationSeconds * 1000)}
      </Text>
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
  playIcon: { color: COLORS.onAccent, fontSize: FONT_SIZE.body, fontWeight: '700' },
  track: { flex: 1, height: 4, borderRadius: 2, backgroundColor: COLORS.surfaceRaised, overflow: 'hidden' },
  trackFill: { height: 4, backgroundColor: COLORS.accent },
  timeText: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption, minWidth: 72, textAlign: 'right' },
});
