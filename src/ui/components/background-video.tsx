/**
 * ui/components/background-video.tsx
 *
 * A song's video playing silently behind Now Playing, in time with the music
 * (the sound always comes from the song, never the video). It plays and
 * pauses with the music, follows its speed, and is moved back into step when
 * it drifts (engines/video-sync.ts). Missing files show nothing.
 * Readability: a light shade at the top for the top bar, then, from the
 * song's title down (`scrimTop`), a gradient from clear to the theme's
 * background colour, solid by the controls, so the title, position bar and
 * buttons are always readable whatever the video shows.
 * Full screen (`isFullScreen`), the whole picture shows (no cropping) and
 * only the bottom is darkened, under the position bar.
 */

import { useVideoPlayer, VideoView, type VideoPlayer } from 'expo-video';
import { useEffect, useState } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';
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
  /** Distance from the top of the screen where the gradient to the background colour starts (the song's title). */
  scrimTop?: number | null;
}

/** The gradient is clear this far above the title, mostly dark this far below it, and solid this far below. */
const SCRIM_LEAD_IN = 40;
const SCRIM_MOSTLY_AT = 120;
const SCRIM_SOLID_AT = 230;

/** Where the scrim's stops fall, as fractions of the screen's height. */
function getScrimStops(scrimTop: number, screenHeight: number): [number, number, number] {
  const toOffset = (y: number) => Math.min(1, Math.max(0, y / screenHeight));
  return [toOffset(scrimTop - SCRIM_LEAD_IN), toOffset(scrimTop + SCRIM_MOSTLY_AT), toOffset(scrimTop + SCRIM_SOLID_AT)];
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

function LoadedBackgroundVideo({ videoPath, isPlaying, currentSeconds, playbackRate, isFullScreen = false, scrimTop = null }: BackgroundVideoProps) {
  const { height: windowHeight } = useWindowDimensions();
  const [screenHeight, setScreenHeight] = useState(windowHeight);
  const [clearAt, mostlyAt, solidAt] = getScrimStops(scrimTop ?? screenHeight * 0.45, screenHeight);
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
    <View
      style={[StyleSheet.absoluteFill, isFullScreen && styles.fullScreen]}
      pointerEvents="none"
      onLayout={(event) => setScreenHeight(event.nativeEvent.layout.height || windowHeight)}
    >
      <VideoView player={player} style={StyleSheet.absoluteFill} contentFit={isFullScreen ? 'contain' : 'cover'} nativeControls={false} allowsPictureInPicture={false} />
      <Svg style={StyleSheet.absoluteFill} width="100%" height="100%">
        <Defs>
          {isFullScreen ? (
            // Full screen: only the bottom darkens, under the position bar.
            <LinearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor="#000" stopOpacity={0} />
              <Stop offset="0.7" stopColor="#000" stopOpacity={0} />
              <Stop offset="1" stopColor="#000" stopOpacity={0.75} />
            </LinearGradient>
          ) : (
            <LinearGradient id="scrim" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={COLORS.background} stopOpacity={0.6} />
              <Stop offset={Math.min(0.14, clearAt)} stopColor={COLORS.background} stopOpacity={0} />
              <Stop offset={clearAt} stopColor={COLORS.background} stopOpacity={0} />
              <Stop offset={mostlyAt} stopColor={COLORS.background} stopOpacity={0.85} />
              <Stop offset={solidAt} stopColor={COLORS.background} stopOpacity={1} />
              <Stop offset="1" stopColor={COLORS.background} stopOpacity={1} />
            </LinearGradient>
          )}
        </Defs>
        <Rect x="0" y="0" width="100%" height="100%" fill="url(#scrim)" />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  fullScreen: { backgroundColor: '#000' },
});
