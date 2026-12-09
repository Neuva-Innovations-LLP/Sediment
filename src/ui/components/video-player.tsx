/**
 * ui/components/video-player.tsx
 *
 * Plays one stored video with the platform's own controls (scrub, fullscreen).
 * expo-video's useVideoPlayer releases the player when this unmounts.
 */

import { useEventListener } from 'expo';
import { useVideoPlayer, VideoView } from 'expo-video';
import { useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';

import { doesAudioFileExist, getAudioFileUri } from '@/services/audio-storage';
import { COLORS, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

interface VideoPlayerProps {
  /** Relative path as stored in the database. */
  videoPath: string;
  /** Starts playing as soon as it loads. */
  shouldAutoPlay?: boolean;
  /** Called when the video reaches its end (playlists use this to advance). */
  onEnded?: () => void;
}

/** A 16:9 video box with native controls. */
export function VideoPlayer(props: VideoPlayerProps) {
  const [isFileMissing] = useState(() => !doesAudioFileExist(props.videoPath));
  if (isFileMissing) {
    return (
      <View style={styles.messageBox}>
        <Text style={styles.messageText}>The video file is missing.</Text>
      </View>
    );
  }
  return <LoadedVideo {...props} />;
}

function LoadedVideo({ videoPath, shouldAutoPlay = false, onEnded }: VideoPlayerProps) {
  const player = useVideoPlayer({ uri: getAudioFileUri(videoPath) }, (createdPlayer) => {
    if (shouldAutoPlay) createdPlayer.play();
  });

  useEventListener(player, 'playToEnd', () => onEnded?.());

  return (
    <VideoView
      player={player}
      style={styles.video}
      nativeControls
      contentFit="contain"
      fullscreenOptions={{ enable: true }}
      allowsPictureInPicture={false}
    />
  );
}

const styles = StyleSheet.create({
  video: { width: '100%', aspectRatio: 16 / 9, borderRadius: RADIUS.md, backgroundColor: '#000' },
  messageBox: { padding: SPACING.sm, borderRadius: RADIUS.sm, backgroundColor: COLORS.surfaceRaised },
  messageText: { color: COLORS.release, fontSize: FONT_SIZE.caption },
});
