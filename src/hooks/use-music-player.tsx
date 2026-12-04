/**
 * hooks/use-music-player.tsx
 *
 * The app-wide music player: one queue that keeps playing while the user
 * moves between screens, shown as the mini-player above the tab bar and the
 * full Now Playing screen. Library, playlists and stations all start playback
 * through it.
 *
 * Built on expo-audio's native AudioPlaylist, which moves to the next track
 * natively. The queue therefore keeps going with the screen off, even while
 * JavaScript is paused in the background.
 * - Shuffle reorders the queue in JS with the current track kept first, then
 *   reloads the native playlist and returns to the same position.
 * - Repeat maps to the playlist's loop mode.
 * - Speed uses the playlist's playback rate, which keeps pitch. (Pitch shifts
 *   live in the practice tools on an idea's page; the native playlist can't do them.)
 * - The sleep timer pauses after a number of minutes (fading out over the
 *   last few seconds), or at the end of the current track.
 * - Play, pause, manual skips and seeks fade the volume briefly
 *   (engines/volume-fade.ts), so changes don't click or cut off mid-note.
 *   Automatic moves to the next track are native and play back to back.
 *
 * Playback status (time, playing) changes several times a second, so screens
 * read it with useAudioPlaylistStatus(player.playlist) themselves. Only the
 * components that show it re-render.
 */

import { useAudioPlaylist, useAudioPlaylistStatus, type AudioMetadata, type AudioPlaylist } from 'expo-audio';
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';

import { getNextRepeatMode, shuffleKeepingFirst, type MusicTrack, type RepeatMode } from '@/engines/music-queue';
import { FADE_DURATIONS_MS, FADE_STEP_MS, getFadeVolume } from '@/engines/volume-fade';
import { claimLockScreen, releaseLockScreen, updateLockScreen } from '@/services/audio-session';
import { doesAudioFileExist, getAudioFileUri } from '@/services/audio-storage';

/** Status updates per second: 4 keeps the position bar moving smoothly without much work. */
const STATUS_UPDATE_INTERVAL_MS = 250;

/** "Previous" restarts the current track once it has played longer than this. */
const RESTART_THRESHOLD_SECONDS = 3;

/** Sleep timer setting. */
export type SleepTimer = { kind: 'minutes'; endsAtMs: number } | { kind: 'end-of-track' } | null;

/** Everything the music player offers to screens. */
export interface MusicPlayer {
  playlist: AudioPlaylist;
  /** The queue in play order (already shuffled when shuffle is on). */
  queue: MusicTrack[];
  /** What the queue came from, e.g. "Playlist · Set list". */
  contextLabel: string | null;
  isShuffled: boolean;
  repeatMode: RepeatMode;
  playbackRate: number;
  sleepTimer: SleepTimer;
  /** Replaces the queue and starts playing at `startIndex` (or a random track with `shuffle`). */
  playTracks: (tracks: MusicTrack[], startIndex: number, contextLabel: string, options?: { shuffle?: boolean }) => void;
  togglePlayPause: () => void;
  playNext: () => void;
  playPrevious: () => void;
  skipToIndex: (index: number) => void;
  seekTo: (seconds: number) => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  setPlaybackRate: (rate: number) => void;
  setSleepTimer: (sleepTimer: SleepTimer) => void;
  /** Stops and empties the queue (hides the mini-player). */
  stop: () => void;
}

const MusicPlayerContext = createContext<MusicPlayer | null>(null);

/** Lock-screen text for a track. */
function getMetadata(track: MusicTrack, contextLabel: string | null): AudioMetadata {
  return { title: track.title, artist: track.subtitle ?? 'Sediment', albumTitle: contextLabel ?? 'Sediment' };
}

/** Loads tracks into the native playlist and selects `startIndex`. */
function loadIntoPlaylist(playlist: AudioPlaylist, tracks: readonly MusicTrack[], startIndex: number): void {
  pauseImmediately(playlist);
  playlist.clear();
  for (const track of tracks) playlist.add({ uri: getAudioFileUri(track.audioPath) });
  if (tracks.length > 0) playlist.skipTo(Math.min(Math.max(startIndex, 0), tracks.length - 1));
}

/** Native property writes, kept outside components (React's no-mutation rule for hook values). */
function applyLoopMode(playlist: AudioPlaylist, repeatMode: RepeatMode): void {
  playlist.loop = repeatMode === 'one' ? 'single' : repeatMode === 'all' ? 'all' : 'none';
}
function applyPlaybackRate(playlist: AudioPlaylist, rate: number): void {
  playlist.playbackRate = rate;
}

// ---------------------------------------------------------------------------
// Volume fades (one app-wide player, so module-level state is enough)
// ---------------------------------------------------------------------------

/** The running fade, if any. */
let activeFade: { timerId: ReturnType<typeof setInterval>; finish: (isComplete: boolean) => void } | null = null;
/** True while a fade-out that ends in a pause is running, so a quick second tap can undo it. */
let isFadingToPause = false;

function applyVolume(playlist: AudioPlaylist, volume: number): void {
  playlist.volume = volume;
}

/** Stops the running fade where it is. Its promise resolves with false. */
function cancelFade(): void {
  if (!activeFade) return;
  const { timerId, finish } = activeFade;
  activeFade = null;
  clearInterval(timerId);
  finish(false);
}

/**
 * Moves the volume to `toVolume` over `durationMs` (equal-power curve).
 * Resolves true when it got there, false if another fade or action replaced it.
 */
function fadeVolumeAsync(playlist: AudioPlaylist, toVolume: number, durationMs: number): Promise<boolean> {
  cancelFade();
  const fromVolume = playlist.volume;
  const startedAtMs = Date.now();
  return new Promise((resolve) => {
    const timerId = setInterval(() => {
      const progress = (Date.now() - startedAtMs) / durationMs;
      applyVolume(playlist, getFadeVolume(progress, fromVolume, toVolume));
      if (progress >= 1 && activeFade?.timerId === timerId) {
        activeFade = null;
        clearInterval(timerId);
        resolve(true);
      }
    }, FADE_STEP_MS);
    activeFade = { timerId, finish: resolve };
  });
}

/** Starts from silence and fades in, so playback never starts with a click. */
function playWithFade(playlist: AudioPlaylist): void {
  isFadingToPause = false;
  cancelFade();
  if (!playlist.playing) applyVolume(playlist, 0);
  playlist.play();
  void fadeVolumeAsync(playlist, 1, FADE_DURATIONS_MS.playIn);
}

/** Fades out, then pauses and resets the volume (so lock-screen Play isn't silent). */
async function pauseWithFadeAsync(playlist: AudioPlaylist, durationMs: number = FADE_DURATIONS_MS.pauseOut): Promise<void> {
  isFadingToPause = true;
  const isComplete = await fadeVolumeAsync(playlist, 0, durationMs);
  if (!isComplete) return;
  isFadingToPause = false;
  playlist.pause();
  applyVolume(playlist, 1);
}

/** Pauses at once (stop, a new queue) and leaves the volume ready for the next play. */
function pauseImmediately(playlist: AudioPlaylist): void {
  isFadingToPause = false;
  cancelFade();
  playlist.pause();
  applyVolume(playlist, 1);
}

/** Runs `change` (skip or seek) in a dip of silence if playing; straight away if not. */
async function changeWithDipAsync(playlist: AudioPlaylist, outMs: number, inMs: number, change: () => void | Promise<void>): Promise<void> {
  if (!playlist.playing || isFadingToPause) {
    await change();
    return;
  }
  const isComplete = await fadeVolumeAsync(playlist, 0, outMs);
  if (!isComplete) return;
  await change();
  // inMs 0: the change starts playback itself (with its own fade-in).
  if (inMs > 0) void fadeVolumeAsync(playlist, 1, inMs);
}

/** Provides the music player to every screen. Mount once, near the root. */
export function MusicPlayerProvider({ children }: { children: ReactNode }) {
  const playlist = useAudioPlaylist({ loop: 'none', updateInterval: STATUS_UPDATE_INTERVAL_MS });
  const status = useAudioPlaylistStatus(playlist);
  const [queue, setQueue] = useState<MusicTrack[]>([]);
  // The order before shuffling, so turning shuffle off restores it.
  const [unshuffledQueue, setUnshuffledQueue] = useState<MusicTrack[]>([]);
  const [contextLabel, setContextLabel] = useState<string | null>(null);
  const [isShuffled, setIsShuffled] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [playbackRate, setPlaybackRateState] = useState(1);
  const [sleepTimer, setSleepTimer] = useState<SleepTimer>(null);
  const hasClaimedLockScreen = useRef(false);

  const currentIndex = queue.length > 0 ? Math.min(Math.max(status.currentIndex, 0), queue.length - 1) : -1;
  const currentTrack = currentIndex >= 0 ? queue[currentIndex] : null;

  useEffect(() => () => releaseLockScreen(playlist), [playlist]);

  const startPlaying = useCallback(
    (track: MusicTrack, label: string | null) => {
      // Claiming every time also pauses any other player (an idea's take, the stem mixer).
      claimLockScreen(playlist, getMetadata(track, label), true);
      hasClaimedLockScreen.current = true;
      playWithFade(playlist);
    },
    [playlist]
  );

  const playTracks = useCallback(
    (tracks: MusicTrack[], startIndex: number, label: string, options?: { shuffle?: boolean }) => {
      const playableTracks = tracks.filter((track) => doesAudioFileExist(track.audioPath));
      if (playableTracks.length === 0) return;
      // Keep the chosen track chosen even if a missing file was filtered out before it.
      const chosenTrack = tracks[startIndex];
      const playableStart = Math.max(0, playableTracks.findIndex((track) => track.trackId === chosenTrack?.trackId));
      // "Shuffle" buttons start from a random track; the rest of the queue is shuffled after it.
      const shouldShuffle = options?.shuffle ?? false;
      const orderedTracks = shouldShuffle
        ? shuffleKeepingFirst(playableTracks, Math.floor(Math.random() * playableTracks.length), Math.random)
        : playableTracks;
      const firstIndex = shouldShuffle ? 0 : playableStart;

      // Fade the old queue out before swapping in the new one.
      void changeWithDipAsync(playlist, FADE_DURATIONS_MS.skipOut, 0, () => {
        loadIntoPlaylist(playlist, orderedTracks, firstIndex);
        applyPlaybackRate(playlist, playbackRate);
        setQueue(orderedTracks);
        setUnshuffledQueue(playableTracks);
        setIsShuffled(shouldShuffle);
        setContextLabel(label);
        startPlaying(orderedTracks[firstIndex], label);
      });
    },
    [playlist, playbackRate, startPlaying]
  );

  const togglePlayPause = useCallback(() => {
    if (!currentTrack) return;
    // A second tap during the pause fade changes its mind: fade back up.
    if (isFadingToPause) {
      isFadingToPause = false;
      void fadeVolumeAsync(playlist, 1, FADE_DURATIONS_MS.playIn);
      return;
    }
    if (status.playing) {
      void pauseWithFadeAsync(playlist);
      return;
    }
    const isAtEnd = currentIndex === queue.length - 1 && status.duration > 0 && status.currentTime >= status.duration - 0.3;
    if (isAtEnd) {
      playlist.skipTo(0);
      void playlist.seekTo(0);
    }
    startPlaying(isAtEnd ? queue[0] : currentTrack, contextLabel);
  }, [contextLabel, currentIndex, currentTrack, playlist, queue, startPlaying, status.currentTime, status.duration, status.playing]);

  const skipToIndex = useCallback(
    (index: number) => {
      if (index < 0 || index >= queue.length) return;
      if (!status.playing) {
        playlist.skipTo(index);
        startPlaying(queue[index], contextLabel);
        return;
      }
      void changeWithDipAsync(playlist, FADE_DURATIONS_MS.skipOut, FADE_DURATIONS_MS.skipIn, () => playlist.skipTo(index));
    },
    [contextLabel, playlist, queue, startPlaying, status.playing]
  );

  const playNext = useCallback(() => {
    if (currentIndex + 1 < queue.length) skipToIndex(currentIndex + 1);
    else if (repeatMode === 'all') skipToIndex(0);
  }, [currentIndex, queue.length, repeatMode, skipToIndex]);

  const playPrevious = useCallback(() => {
    if (status.currentTime > RESTART_THRESHOLD_SECONDS || currentIndex <= 0) {
      void changeWithDipAsync(playlist, FADE_DURATIONS_MS.seekOut, FADE_DURATIONS_MS.seekIn, () => playlist.seekTo(0));
      return;
    }
    skipToIndex(currentIndex - 1);
  }, [currentIndex, playlist, skipToIndex, status.currentTime]);

  const seekTo = useCallback(
    (seconds: number) => void changeWithDipAsync(playlist, FADE_DURATIONS_MS.seekOut, FADE_DURATIONS_MS.seekIn, () => playlist.seekTo(seconds)),
    [playlist]
  );

  const toggleShuffle = useCallback(() => {
    if (!currentTrack) return;
    const positionSeconds = status.currentTime;
    const wasPlaying = status.playing;
    const nextQueue = isShuffled
      ? unshuffledQueue
      : shuffleKeepingFirst(queue, currentIndex, Math.random);
    const nextIndex = Math.max(0, nextQueue.findIndex((track) => track.trackId === currentTrack.trackId));
    loadIntoPlaylist(playlist, nextQueue, nextIndex);
    void playlist.seekTo(positionSeconds);
    if (wasPlaying) playlist.play();
    setQueue(nextQueue);
    setIsShuffled(!isShuffled);
  }, [currentIndex, currentTrack, isShuffled, playlist, queue, status.currentTime, status.playing, unshuffledQueue]);

  const cycleRepeat = useCallback(() => {
    const nextMode = getNextRepeatMode(repeatMode);
    applyLoopMode(playlist, nextMode);
    setRepeatMode(nextMode);
  }, [playlist, repeatMode]);

  const setPlaybackRate = useCallback(
    (rate: number) => {
      applyPlaybackRate(playlist, rate);
      setPlaybackRateState(rate);
    },
    [playlist]
  );

  const stop = useCallback(() => {
    pauseImmediately(playlist);
    playlist.clear();
    releaseLockScreen(playlist);
    hasClaimedLockScreen.current = false;
    setQueue([]);
    setUnshuffledQueue([]);
    setContextLabel(null);
    setSleepTimer(null);
  }, [playlist]);

  // Keep the lock screen's title in step with the current track.
  const currentTrackId = currentTrack?.trackId ?? null;
  useEffect(() => {
    if (!hasClaimedLockScreen.current || !currentTrack) return;
    updateLockScreen(playlist, getMetadata(currentTrack, contextLabel));
    // The track object changes identity on every queue load; its id is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playlist, currentTrackId, contextLabel]);

  // Sleep timer: a number of minutes.
  useEffect(() => {
    if (sleepTimer?.kind !== 'minutes') return;
    // Starts fading early so the music has drifted off by the chosen time.
    const timeoutId = setTimeout(() => {
      setSleepTimer(null);
      void pauseWithFadeAsync(playlist, FADE_DURATIONS_MS.sleepOut);
    }, Math.max(0, sleepTimer.endsAtMs - FADE_DURATIONS_MS.sleepOut - Date.now()));
    return () => clearTimeout(timeoutId);
  }, [playlist, sleepTimer]);

  // Sleep timer: end of the current track (checked on each status update).
  const isNearTrackEnd = status.duration > 0 && status.currentTime >= status.duration - 0.6;
  useEffect(() => {
    if (sleepTimer?.kind !== 'end-of-track' || !isNearTrackEnd) return;
    // Same shape as the minutes timer: act in a timer callback, not in the effect body.
    const timeoutId = setTimeout(() => {
      playlist.pause();
      setSleepTimer(null);
    }, 0);
    return () => clearTimeout(timeoutId);
  }, [isNearTrackEnd, playlist, sleepTimer]);

  const musicPlayer = useMemo<MusicPlayer>(
    () => ({
      playlist,
      queue,
      contextLabel,
      isShuffled,
      repeatMode,
      playbackRate,
      sleepTimer,
      playTracks,
      togglePlayPause,
      playNext,
      playPrevious,
      skipToIndex,
      seekTo,
      toggleShuffle,
      cycleRepeat,
      setPlaybackRate,
      setSleepTimer,
      stop,
    }),
    [
      playlist,
      queue,
      contextLabel,
      isShuffled,
      repeatMode,
      playbackRate,
      sleepTimer,
      playTracks,
      togglePlayPause,
      playNext,
      playPrevious,
      skipToIndex,
      seekTo,
      toggleShuffle,
      cycleRepeat,
      setPlaybackRate,
      stop,
    ]
  );

  return <MusicPlayerContext.Provider value={musicPlayer}>{children}</MusicPlayerContext.Provider>;
}

/** The music player. Must be inside MusicPlayerProvider. */
export function useMusicPlayer(): MusicPlayer {
  const musicPlayer = useContext(MusicPlayerContext);
  if (!musicPlayer) throw new Error('useMusicPlayer must be used inside MusicPlayerProvider');
  return musicPlayer;
}

/** The current track and its index, read from live status. */
export function useCurrentTrack(): { track: MusicTrack | null; index: number } {
  const { playlist, queue } = useMusicPlayer();
  const status = useAudioPlaylistStatus(playlist);
  if (queue.length === 0) return { track: null, index: -1 };
  const index = Math.min(Math.max(status.currentIndex, 0), queue.length - 1);
  return { track: queue[index], index };
}

/**
 * Position and length of the current track for display.
 * Right after a track change the player can report the new index with the old
 * track's time, or a duration of 0 while the new file loads. The track's known
 * duration fills the gap, and the time is clamped so the bar never runs past the end.
 */
export function usePlaybackProgress(): { currentSeconds: number; durationSeconds: number; isPlaying: boolean } {
  const { playlist } = useMusicPlayer();
  const status = useAudioPlaylistStatus(playlist);
  const { track } = useCurrentTrack();
  const knownSeconds = (track?.durationMs ?? 0) / 1000;
  const durationSeconds = status.duration > 0 ? status.duration : knownSeconds;
  const currentSeconds = durationSeconds > 0 ? Math.min(Math.max(status.currentTime, 0), durationSeconds) : Math.max(status.currentTime, 0);
  return { currentSeconds, durationSeconds, isPlaying: status.playing };
}
