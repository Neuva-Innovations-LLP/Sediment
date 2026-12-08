/**
 * ui/components/background-video.tsx
 *
 * A song's video playing silently behind Now Playing, in time with the music
 * (the sound always comes from the song, never the video). It plays and
 * pauses with the music, follows its speed, and is moved back into step when
 * it drifts (engines/video-sync.ts). A gradient over it keeps the controls
 * and lyrics readable. Missing files show nothing.
 * Full screen (`isFullScreen`), the whole picture shows (no cropping) and
 * only the bottom is darkened, under the position bar.
 */

import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { getVideoSyncTime, shouldResyncVideo } from '@/engines/video-sync';
import { doesAudioFileExist, getAudioFileUri } from '@/services/audio-storage';
import { COLORS } from '@/ui/theme';

interface BackgroundVideoProps {
  /** Relative path of the video file. */
  videoPath: string;
  isPlaying: boolean;
  /** The music's position. */
  currentSeconds: number;
  playbackRate: number;
  /** Shows the whole picture, for the full-screen view. */
  isFullScreen?: boolean;
}

/** Sets the video's speed (a function, so the hook's player isn't changed in place). */
function setVideoSpeed(videoPlayer: VideoPlayer, playbackRate: number): void {
  videoPlayer.playbackRate = playbackRate;
}

/** Moves the video back into step with the music when it has drifted. */
function keepVideoInStep(videoPlayer: VideoPlayer, musicSeconds: number): void {
  const target = getVideoSyncTime(musicSeconds, videoPlayer.duration);
  if (shouldResyncVideo(videoPlayer.currentTime, target, videoPlayer.duration)) videoPlayer.currentTime = target;
}

/** Full-screen muted video with a readability gradient. */
export function BackgroundVideo(props: BackgroundVideoProps) {
  const [isFileMissing] = useState(() => !doesAudioFileExist(props.videoPath));
  if (isFileMissing) return null;
  return <LoadedBackgroundVideo {...props} />;
}

function LoadedBackgroundVideo({ videoPath, isPlaying, currentSeconds, playbackRate, isFullScreen = false }: BackgroundVideoProps) {
  const player = useVideoPlayer({ uri: getAudioFileUri(videoPath) }, (createdPlayer) => {
    // Silent, and never takes the audio from the music.
    createdPlayer.muted = true;
    createdPlayer.audioMixingMode = 'mixWithOthers';
    createdPlayer.loop = true;
    createdPlayer.showNowPlayingNotification = false;
  });

  useEffect(() => setVideoSpeed(player, playbackRate), [player, playbackRate]);

  useEffect(() => {
    if (isPlaying) player.play();
    else player.pause();
  }, [player, isPlaying]);

  useEffect(() => keepVideoInStep(player, currentSeconds), [player, currentSeconds]);

  return (
    <View style={[StyleSheet.absoluteFill, isFullScreen && styles.fullScreen]} pointerEvents="none">
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit={isFullScreen ? 'contain' : 'cover'} nativeControls={false} allowsPictureInPicture={false} />
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          <LinearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={COLORS.background} stopOpacity={isFullScreen ? 0 : 0.55} />
            <Stop offset="0.35" stopColor={COLORS.background} stopOpacity={isFullScreen ? 0 : 0.1} />
            <Stop offset="0.6" stopColor={COLORS.background} stopOpacity={isFullScreen ? 0 : 0.55} />
            <Stop offset="1" stopColor={COLORS.background} stopOpacity={isFullScreen ? 0.75 : 0.92} />
          </LinearGradient>
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#scrim)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  fullScreen: { backgroundColor: '#000' },
});
