/**
 * ui/components/mini-player.tsx
 *
 * The bar above the tabs while something is playing: cover, title, play/pause
 * and next, with a thin progress line along its bottom edge. Tap it to open
 * Now Playing. Hidden when the queue is empty; it eases in when music starts.
 */

import { router } from 'expo-router';
import { Animated, Pressable, StyleSheet, Text, View } from 'react-native';

import { useAudioMetadata } from '@/hooks/use-audio-metadata';
import type { MusicTrack } from '@/engines/music-queue';
import { useCurrentTrack, useIsMusicPlaying, useMusicPlayer, usePlaybackProgress } from '@/hooks/use-music-player';
import { CoverArt } from '@/ui/components/cover-art';
import { Icon } from '@/ui/icons';
import { useEntrance } from '@/ui/motion';
import { COLORS, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

/** Mini-player; renders nothing when nothing is queued. */
export function MiniPlayer() {
  const { track } = useCurrentTrack();
  return track ? <MiniPlayerBar track={track} /> : null;
}

/** The bar itself; mounted when music starts, so its entrance plays then. */
function MiniPlayerBar({ track }: { track: MusicTrack }) {
  const player = useMusicPlayer();
  const isPlaying = useIsMusicPlaying();
  const fileMetadata = useAudioMetadata(track.audioPath);
  const entranceStyle = useEntrance();

  return (
    <Animated.View style={entranceStyle}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Now playing: ${track.title}. Opens the player.`}
        onPress={() => router.push('/now-playing')}
        style={({ pressed }) => [styles.bar, pressed && styles.pressed]}
      >
        <CoverArt seed={track.fragmentId} musicalKey={track.musicalKey} tempoBpm={track.tempoBpm} artworkUri={fileMetadata?.artworkUri} size={40} />
        <View style={styles.text}>
          <Text style={styles.title} numberOfLines={1}>
            {track.title}
          </Text>
          <Text style={styles.subtitle} numberOfLines={1}>
            {track.artist ?? fileMetadata?.artist ?? track.subtitle ?? player.contextLabel ?? 'Sediment'}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
          onPress={player.togglePlayPause}
          hitSlop={10}
          style={styles.control}
        >
          <Icon name={isPlaying ? 'pause' : 'play'} size={26} />
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel="Next" onPress={player.playNext} hitSlop={10} style={styles.control}>
          <Icon name="next" size={22} />
        </Pressable>
        <ProgressLine />
      </Pressable>
    </Animated.View>
  );
}

/** The thin progress line. Its own component, so only it redraws as the song plays. */
function ProgressLine() {
  const progress = usePlaybackProgress();
  const progressRatio = progress.durationSeconds > 0 ? progress.currentSeconds / progress.durationSeconds : 0;
  return (
    <View style={styles.progressTrack}>
      <View style={[styles.progressFill, { width: `${progressRatio * 100}%` }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.sm + 4,
    marginHorizontal: SPACING.sm,
    marginBottom: SPACING.xs + 2,
    paddingLeft: SPACING.sm,
    paddingRight: SPACING.xs,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceRaised,
    overflow: 'hidden',
  },
  pressed: { opacity: 0.85 },
  text: { flex: 1, gap: 1 },
  title: {
    color: COLORS.textPrimary,
    fontSize: FONT_SIZE.body,
    fontWeight: '600',
  },
  subtitle: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption },
  control: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressTrack: {
    position: 'absolute',
    left: SPACING.sm,
    right: SPACING.sm,
    bottom: 0,
    height: 2,
    backgroundColor: COLORS.border,
  },
  progressFill: { height: 2, backgroundColor: COLORS.accent },
});
