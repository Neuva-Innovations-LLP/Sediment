/**
 * engines/video-sync.ts
 *
 * Keeps a muted background video in step with the music on Now Playing.
 * A video as long as the song follows it frame for frame; a shorter clip
 * (a loop, a short performance) repeats, picking up where the song is.
 * Pure, so it's unit-tested; ui/components/background-video.tsx applies it.
 */

/** The video is moved only when it has drifted further than this from the music. */
export const VIDEO_SYNC_TOLERANCE_SECONDS = 1;

/** Where the video should be when the music is at `musicSeconds`. */
export function getVideoSyncTime(musicSeconds: number, videoDurationSeconds: number): number {
  if (!Number.isFinite(musicSeconds) || musicSeconds <= 0) return 0;
  if (!Number.isFinite(videoDurationSeconds) || videoDurationSeconds <= 0) return musicSeconds;
  return musicSeconds % videoDurationSeconds;
}

/**
 * Whether the video is far enough from `targetSeconds` to seek it. Distance
 * is measured around the loop, so 0.2 s and 9.9 s of a 10 s clip are close.
 */
export function shouldResyncVideo(videoSeconds: number, targetSeconds: number, videoDurationSeconds: number): boolean {
  if (!Number.isFinite(videoDurationSeconds) || videoDurationSeconds <= 0) return false;
  const distance = Math.abs(videoSeconds - targetSeconds);
  const aroundTheLoop = Math.min(distance, videoDurationSeconds - distance);
  return aroundTheLoop > VIDEO_SYNC_TOLERANCE_SECONDS;
}
