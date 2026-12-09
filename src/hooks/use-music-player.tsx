/**
 * hooks/use-music-player.tsx
 *
 * The app-wide music player: one queue that keeps playing while the user
 * moves between screens, shown as the mini-player above the tab bar and the
 * full Now Playing screen. Library, playlists and stations all start playback
 * through it.
 *
 * Built on react-native-audio-api (DEVLOG 022), so the sound can go through
 * the live equaliser (services/music-output.ts):
 *   Audio tag (streams the current file) → equaliser → volume → speaker.
 * - The provider renders one invisible <Audio> tag whose source is the current
 *   track. Moving to another track changes the source; each load is routed
 *   through the equaliser and, if playback is wanted, started.
 * - At the end of a track JS picks the next one (repeat all wraps round;
 *   repeat one loops the file natively). The lock-screen notification runs a
 *   foreground service on Android, so JS keeps running with the screen off.
 * - Shuffle reorders the queue in JS with the current track kept first.
 * - Speed keeps pitch (the library's time-stretch).
 * - The sleep timer pauses after a number of minutes (fading out over the
 *   last few seconds), or at the end of the current track.
 * - Play, pause, manual skips and seeks fade the volume briefly
 *   (engines/volume-fade.ts), so changes don't click or cut off mid-note.
 * - Stems (0.1.2): Now Playing can switch a song from its mixed file to its
 *   stems (vocals, instrumental…), each on or off. The main tag keeps playing
 *   muted, as the clock: one more hidden Audio tag per stem follows it
 *   (play, pause, seek) and is pulled back into line when it drifts
 *   (engines/stem-mix.ts). Stems go through the same equaliser and fades.
 *
 * Playback status (time, playing, index) changes several times a second; it
 * lives in a small store read with useMusicStatus(), so only the components
 * that show it re-render.
 */

import { useSQLiteContext } from 'expo-sqlite';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from 'react';
import { StyleSheet, View } from 'react-native';
import { Audio, PlaybackNotificationManager, type AudioTagHandle } from 'react-native-audio-api';

import { subscribeToDataChanges } from '@/data/data-changes';
import { getAllFragmentsAsync } from '@/data/fragment-repository';
import { getSettingsAsync } from '@/data/settings-repository';
import { getNextRepeatMode, refreshQueueDetails, shuffleKeepingFirst, type MusicTrack, type RepeatMode } from '@/engines/music-queue';
import { estimatePositionSeconds, shouldResyncStem, STEM_SYNC_INTERVAL_MS, toggleStemInMix, type PlayerStemMix } from '@/engines/stem-mix';
import { FADE_DURATIONS_MS, FADE_STEP_MS, getFadeVolume } from '@/engines/volume-fade';
import { claimAudioFocus, releaseAudioFocus, type AudioFocusOwner } from '@/services/audio-session';
import { doesAudioFileExist, getAudioFileUri } from '@/services/audio-storage';
import {
  disconnectStem,
  getMusicContext,
  getMusicVolume,
  resumeMusicContextAsync,
  routeStemThroughEqualizer,
  routeTrackThroughEqualizer,
  setLiveEqualizer,
  setMusicVolume,
} from '@/services/music-output';

/** Position updates shown at most this often. */
const STATUS_UPDATE_INTERVAL_MS = 250;

/** "Previous" restarts the current track once it has played longer than this. */
const RESTART_THRESHOLD_SECONDS = 3;

/** Lock-screen skip buttons jump this far, when shown. */
const NOTIFICATION_SKIP_SECONDS = 10;

/** Sleep timer setting. */
export type SleepTimer = { kind: 'minutes'; endsAtMs: number } | { kind: 'end-of-track' } | null;

/** Live playback state. */
export interface MusicStatus {
  /** Index into the queue (0 when empty). */
  currentIndex: number;
  currentTime: number;
  playing: boolean;
}

/** One stem of the current song, as the player needs it. */
export interface PlayerStem {
  stemId: string;
  label: string | null;
  audioPath: string;
  durationMs: number | null;
}

/** Everything the music player offers to screens. */
export interface MusicPlayer {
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
  /** Pauses at once (another screen needs quiet). */
  pause: () => void;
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
  /** Which stems are heard, once the current track plays its stems instead of its mixed file; null for the mixed file. */
  stemMix: PlayerStemMix | null;
  /** Switches a stem of the current track on or off (the first tap moves from the mixed file to the stems). */
  toggleStem: (stems: readonly PlayerStem[], stemId: string) => void;
  /** Goes back to the song's own mixed file. */
  playOriginalMix: () => void;
}

const MusicPlayerContext = createContext<MusicPlayer | null>(null);

// ---------------------------------------------------------------------------
// Status store
// ---------------------------------------------------------------------------

let musicStatus: MusicStatus = { currentIndex: 0, currentTime: 0, playing: false };
const statusListeners = new Set<() => void>();
let lastPositionNotifyMs = 0;
/** The main tag's last reported position (unthrottled), which stems follow. */
let lastMasterReport = { seconds: 0, atMs: 0 };

/** Stem tags now mounted, by stem id, so a seek reaches them straight away (one app-wide player). */
const stemSeekers = new Map<string, (seconds: number) => void>();

function reportMasterPosition(seconds: number): void {
  lastMasterReport = { seconds, atMs: Date.now() };
}

function setMusicStatus(patch: Partial<MusicStatus>): void {
  musicStatus = { ...musicStatus, ...patch };
  for (const listener of statusListeners) listener();
}

function subscribeToStatus(listener: () => void): () => void {
  statusListeners.add(listener);
  return () => statusListeners.delete(listener);
}

/** Live playback status. Re-renders on every position update (4 times a second while playing). */
export function useMusicStatus(): MusicStatus {
  return useSyncExternalStore(subscribeToStatus, () => musicStatus);
}

/**
 * One piece of the live status. Re-renders only when that piece changes, so
 * lists and bars that don't show the position stay still while music plays.
 * `select` must return a plain value (number, boolean), not a new object.
 */
export function useMusicStatusValue<Value>(select: (status: MusicStatus) => Value): Value {
  return useSyncExternalStore(subscribeToStatus, () => select(musicStatus));
}

const selectCurrentIndex = (status: MusicStatus) => status.currentIndex;
const selectIsPlaying = (status: MusicStatus) => status.playing;

/** True while music is playing (not paused). */
export function useIsMusicPlaying(): boolean {
  return useMusicStatusValue(selectIsPlaying);
}

// ---------------------------------------------------------------------------
// Volume fades (one app-wide player, so module-level state is enough)
// ---------------------------------------------------------------------------

/** The running fade, if any. */
let activeFade: { timerId: ReturnType<typeof setInterval>; finish: (isComplete: boolean) => void } | null = null;
/** True while a fade-out that ends in a pause is running, so a quick second tap can undo it. */
let isFadingToPause = false;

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
function fadeVolumeAsync(toVolume: number, durationMs: number): Promise<boolean> {
  cancelFade();
  const fromVolume = getMusicVolume();
  const startedAtMs = Date.now();
  return new Promise((resolve) => {
    const timerId = setInterval(() => {
      const progress = (Date.now() - startedAtMs) / durationMs;
      setMusicVolume(getFadeVolume(progress, fromVolume, toVolume));
      if (progress >= 1 && activeFade?.timerId === timerId) {
        activeFade = null;
        clearInterval(timerId);
        resolve(true);
      }
    }, FADE_STEP_MS);
    activeFade = { timerId, finish: resolve };
  });
}

// ---------------------------------------------------------------------------
// Lock-screen notification
// ---------------------------------------------------------------------------

/**
 * True once the buttons are turned on for the notification now showing.
 * Android forgets every button when the notification is hidden (stop, or
 * swiped away), so they are turned on again with the next show; without
 * this the notification came back with no play button.
 */
let areNotificationControlsOn = false;

/** The buttons the notification shows: previous, play / pause, next, and seeking on the bar. */
async function enableNotificationControlsAsync(): Promise<void> {
  await Promise.all([
    PlaybackNotificationManager.enableControl('play', true),
    PlaybackNotificationManager.enableControl('pause', true),
    PlaybackNotificationManager.enableControl('nextTrack', true),
    PlaybackNotificationManager.enableControl('previousTrack', true),
    PlaybackNotificationManager.enableControl('seekTo', true),
    PlaybackNotificationManager.enableControl('skipForward', false),
    PlaybackNotificationManager.enableControl('skipBackward', false),
  ]);
}

/** Shows or updates the notification. Never throws (Expo Go and old builds lack it). */
function showNotification(track: MusicTrack, contextLabel: string | null, isPlaying: boolean, elapsedSeconds: number): void {
  const needsControls = !areNotificationControlsOn;
  areNotificationControlsOn = true;
  PlaybackNotificationManager.show({
    title: track.title,
    artist: track.artist ?? track.subtitle ?? 'Sediment',
    album: contextLabel ?? 'Sediment',
    duration: track.durationMs ? track.durationMs / 1000 : undefined,
    elapsedTime: elapsedSeconds,
    state: isPlaying ? 'playing' : 'paused',
    skipInterval: NOTIFICATION_SKIP_SECONDS,
  })
    .then(() => (needsControls ? enableNotificationControlsAsync() : undefined))
    .catch((caughtError: unknown) => {
      areNotificationControlsOn = false;
      console.warn('[music] notification failed:', caughtError);
    });
}

function hideNotification(): void {
  areNotificationControlsOn = false;
  PlaybackNotificationManager.hide().catch(() => undefined);
}

/** Plain file path for the Audio tag. */
function getTrackSource(track: MusicTrack | null): string {
  return track ? getAudioFileUri(track.audioPath) : '';
}

/** Provides the music player to every screen. Mount once, near the root. */
export function MusicPlayerProvider({ children }: { children: ReactNode }) {
  const database = useSQLiteContext();
  const audioRef = useRef<AudioTagHandle>(null);
  // Only the index and play state: the position ticks would re-render the provider for nothing.
  const statusIndex = useMusicStatusValue(selectCurrentIndex);
  const isPlaying = useMusicStatusValue(selectIsPlaying);
  const [queue, setQueue] = useState<MusicTrack[]>([]);
  // The order before shuffling, so turning shuffle off restores it.
  const [unshuffledQueue, setUnshuffledQueue] = useState<MusicTrack[]>([]);
  const [contextLabel, setContextLabel] = useState<string | null>(null);
  const [isShuffled, setIsShuffled] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('off');
  const [playbackRate, setPlaybackRateState] = useState(1);
  const [sleepTimer, setSleepTimer] = useState<SleepTimer>(null);
  const [stemMix, setStemMix] = useState<PlayerStemMix | null>(null);
  const [stemSources, setStemSources] = useState<readonly PlayerStem[]>([]);

  const currentIndex = queue.length > 0 ? Math.min(Math.max(statusIndex, 0), queue.length - 1) : -1;
  const currentTrack = currentIndex >= 0 ? queue[currentIndex] : null;
  const currentSource = getTrackSource(currentTrack);

  // Read by Audio tag callbacks, which fire outside React's render cycle.
  const latest = useRef({ queue, currentIndex, currentTrack, contextLabel, repeatMode, sleepTimer, currentSource });
  // A layout effect, so it is current before the Audio tag's own effects load the new source.
  useLayoutEffect(() => {
    latest.current = { queue, currentIndex, currentTrack, contextLabel, repeatMode, sleepTimer, currentSource };
  });
  /** The source that should start playing as soon as it has loaded (null: just load). */
  const playOnLoadSource = useRef<string | null>(null);

  // The equaliser from Settings applies from the first note.
  useEffect(() => {
    void getSettingsAsync(database).then((settings) => setLiveEqualizer(settings.equalizer));
  }, [database]);

  // Edits made while a song plays (title, lyrics, artist, key, tempo) show at
  // once in the mini-player, Now Playing and the lock screen. Only details
  // change: the queue's order and audio stay as they are.
  const hasQueue = queue.length > 0;
  useEffect(() => {
    if (!hasQueue) return;
    return subscribeToDataChanges((changedTables) => {
      if (!changedTables.has('fragments')) return;
      void getAllFragmentsAsync(database)
        .then((fragments) => {
          const fragmentsById = new Map(fragments.map((fragment) => [fragment.id, fragment]));
          setQueue((current) => refreshQueueDetails(current, fragmentsById));
          setUnshuffledQueue((current) => refreshQueueDetails(current, fragmentsById));
        })
        .catch((caughtError: unknown) => console.warn('[music] refreshing track details failed:', caughtError));
    });
  }, [database, hasQueue]);

  /** Starts the loaded track with a fade-in. */
  const startAudio = useCallback(() => {
    const handle = audioRef.current;
    if (!handle) return;
    isFadingToPause = false;
    cancelFade();
    if (!musicStatus.playing) setMusicVolume(0);
    void resumeMusicContextAsync();
    handle.play();
    setMusicStatus({ playing: true });
    void fadeVolumeAsync(1, FADE_DURATIONS_MS.playIn);
  }, []);

  /** Pauses at once and leaves the volume ready for the next play. */
  const pauseImmediately = useCallback(() => {
    isFadingToPause = false;
    cancelFade();
    playOnLoadSource.current = null;
    audioRef.current?.pause();
    setMusicVolume(1);
    setMusicStatus({ playing: false });
  }, []);

  /** Fades out, then pauses. */
  const pauseWithFadeAsync = useCallback(async (durationMs: number = FADE_DURATIONS_MS.pauseOut) => {
    isFadingToPause = true;
    const isComplete = await fadeVolumeAsync(0, durationMs);
    if (!isComplete) return;
    isFadingToPause = false;
    playOnLoadSource.current = null;
    audioRef.current?.pause();
    setMusicVolume(1);
    setMusicStatus({ playing: false });
  }, []);

  // Another player (an idea's take, the stem mixer) taking over pauses the music.
  const focusOwner = useMemo<AudioFocusOwner>(() => ({ pause: () => pauseImmediately() }), [pauseImmediately]);
  useEffect(() => () => releaseAudioFocus(focusOwner), [focusOwner]);

  /** Makes `index` current and plays it from the start. */
  const goToIndexAndPlay = useCallback(
    (tracks: readonly MusicTrack[], index: number) => {
      const nextSource = getTrackSource(tracks[index] ?? null);
      claimAudioFocus(focusOwner);
      setMusicStatus({ currentIndex: index, currentTime: 0 });
      reportMasterPosition(0);
      if (nextSource === latest.current.currentSource && audioRef.current) {
        // Same file already loaded: no new load will come, so restart it here.
        audioRef.current.seekToTime(0);
        startAudio();
      } else {
        // Plays when the new source reports onLoad.
        playOnLoadSource.current = nextSource;
        setMusicStatus({ playing: true });
      }
    },
    [focusOwner, startAudio]
  );

  /** Runs `change` (skip or seek) in a dip of silence if playing; straight away if not. */
  const changeWithDipAsync = useCallback(async (outMs: number, inMs: number, change: () => void) => {
    if (!musicStatus.playing || isFadingToPause) {
      change();
      return;
    }
    const isComplete = await fadeVolumeAsync(0, outMs);
    if (!isComplete) return;
    change();
    if (inMs > 0) void fadeVolumeAsync(1, inMs);
  }, []);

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
      void changeWithDipAsync(FADE_DURATIONS_MS.skipOut, 0, () => {
        setQueue(orderedTracks);
        setUnshuffledQueue(playableTracks);
        setIsShuffled(shouldShuffle);
        setContextLabel(label);
        goToIndexAndPlay(orderedTracks, firstIndex);
      });
    },
    [changeWithDipAsync, goToIndexAndPlay]
  );

  const togglePlayPause = useCallback(() => {
    const { currentTrack: track, currentIndex: index, queue: tracks } = latest.current;
    if (!track) return;
    // A second tap during the pause fade changes its mind: fade back up.
    if (isFadingToPause) {
      isFadingToPause = false;
      void fadeVolumeAsync(1, FADE_DURATIONS_MS.playIn);
      return;
    }
    if (musicStatus.playing) {
      void pauseWithFadeAsync();
      return;
    }
    const knownSeconds = (track.durationMs ?? 0) / 1000;
    const isAtEnd = index === tracks.length - 1 && knownSeconds > 0 && musicStatus.currentTime >= knownSeconds - 0.3;
    claimAudioFocus(focusOwner);
    if (isAtEnd) {
      goToIndexAndPlay(tracks, 0);
      return;
    }
    startAudio();
  }, [focusOwner, goToIndexAndPlay, pauseWithFadeAsync, startAudio]);

  const skipToIndex = useCallback(
    (index: number) => {
      const tracks = latest.current.queue;
      if (index < 0 || index >= tracks.length) return;
      if (!musicStatus.playing) {
        goToIndexAndPlay(tracks, index);
        return;
      }
      // The new track starts with its own fade-in.
      void changeWithDipAsync(FADE_DURATIONS_MS.skipOut, 0, () => goToIndexAndPlay(tracks, index));
    },
    [changeWithDipAsync, goToIndexAndPlay]
  );

  const playNext = useCallback(() => {
    const { currentIndex: index, queue: tracks, repeatMode: mode } = latest.current;
    if (index + 1 < tracks.length) skipToIndex(index + 1);
    else if (mode === 'all') skipToIndex(0);
  }, [skipToIndex]);

  const seekTo = useCallback(
    (seconds: number) =>
      void changeWithDipAsync(FADE_DURATIONS_MS.seekOut, FADE_DURATIONS_MS.seekIn, () => {
        audioRef.current?.seekToTime(seconds);
        reportMasterPosition(seconds);
        for (const seekStem of stemSeekers.values()) seekStem(seconds);
        setMusicStatus({ currentTime: seconds });
      }),
    [changeWithDipAsync]
  );

  const playPrevious = useCallback(() => {
    const index = latest.current.currentIndex;
    if (musicStatus.currentTime > RESTART_THRESHOLD_SECONDS || index <= 0) {
      seekTo(0);
      return;
    }
    skipToIndex(index - 1);
  }, [seekTo, skipToIndex]);

  const toggleShuffle = useCallback(() => {
    const { currentTrack: track, currentIndex: index, queue: tracks } = latest.current;
    if (!track) return;
    const nextQueue = isShuffled ? unshuffledQueue : shuffleKeepingFirst(tracks, index, Math.random);
    const nextIndex = Math.max(0, nextQueue.findIndex((candidate) => candidate.trackId === track.trackId));
    // Same track stays loaded and playing; only the order around it changes.
    setQueue(nextQueue);
    setMusicStatus({ currentIndex: nextIndex });
    setIsShuffled(!isShuffled);
  }, [isShuffled, unshuffledQueue]);

  const cycleRepeat = useCallback(() => setRepeatMode((mode) => getNextRepeatMode(mode)), []);

  const setPlaybackRate = useCallback((rate: number) => setPlaybackRateState(rate), []);

  const stop = useCallback(() => {
    pauseImmediately();
    releaseAudioFocus(focusOwner);
    hideNotification();
    setQueue([]);
    setUnshuffledQueue([]);
    setContextLabel(null);
    setSleepTimer(null);
    setStemMix(null);
    setMusicStatus({ currentIndex: 0, currentTime: 0, playing: false });
  }, [focusOwner, pauseImmediately]);

  const toggleStem = useCallback((stems: readonly PlayerStem[], stemId: string) => {
    const trackId = latest.current.currentTrack?.trackId;
    if (!trackId || stems.length === 0) return;
    setStemSources(stems);
    setStemMix((current) => toggleStemInMix(current, trackId, stems.map((stem) => stem.stemId), stemId));
  }, []);

  const playOriginalMix = useCallback(() => setStemMix(null), []);

  // ---- Audio tag events -----------------------------------------------------

  const handleLoad = useCallback(() => {
    const handle = audioRef.current;
    if (!handle) return;
    routeTrackThroughEqualizer(handle);
    if (playOnLoadSource.current !== null && playOnLoadSource.current === latest.current.currentSource) {
      playOnLoadSource.current = null;
      startAudio();
    }
  }, [startAudio]);

  const handleEnded = useCallback(() => {
    const { currentIndex: index, queue: tracks, repeatMode: mode, sleepTimer: timer } = latest.current;
    const isLast = index + 1 >= tracks.length;
    if (timer?.kind === 'end-of-track' || (isLast && mode !== 'all')) {
      // Stop here. The finished file reloads itself, ready to play again.
      if (timer?.kind === 'end-of-track') setSleepTimer(null);
      playOnLoadSource.current = null;
      setMusicStatus({ playing: false });
      return;
    }
    const nextIndex = isLast ? 0 : index + 1;
    const nextSource = getTrackSource(tracks[nextIndex] ?? null);
    // Either the new source loads, or (one-track repeat all) the same file reloads: both start on load.
    playOnLoadSource.current = nextSource;
    setMusicStatus({ currentIndex: nextIndex, currentTime: 0, playing: true });
    setMusicVolume(1);
  }, []);

  const handlePositionChange = useCallback((seconds: number) => {
    reportMasterPosition(seconds);
    const nowMs = Date.now();
    if (nowMs - lastPositionNotifyMs < STATUS_UPDATE_INTERVAL_MS) return;
    lastPositionNotifyMs = nowMs;
    setMusicStatus({ currentTime: seconds });
  }, []);

  const handleError = useCallback((error: Error) => {
    console.warn('[music] playback error:', error);
    playOnLoadSource.current = null;
    setMusicStatus({ playing: false });
  }, []);

  // ---- Lock screen ------------------------------------------------------------

  // Keep the notification in step with the track and play state.
  const currentTrackId = currentTrack?.trackId ?? null;

  // Stems belong to one track: another track plays its mixed file (the old mix no longer matches).
  const isStemMode = stemMix !== null && stemMix.trackId === currentTrackId && stemSources.length > 0;
  useEffect(() => {
    if (!currentTrack) return;
    showNotification(currentTrack, contextLabel, isPlaying, musicStatus.currentTime);
    // The track object changes identity on every queue load; its id is what matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentTrackId, contextLabel, isPlaying]);

  // Buttons on the lock screen and notification.
  const remote = useRef({ togglePlayPause, playNext, playPrevious, seekTo, stop });
  useEffect(() => {
    remote.current = { togglePlayPause, playNext, playPrevious, seekTo, stop };
  });
  useEffect(() => {
    const subscriptions = [
      PlaybackNotificationManager.addEventListener('playbackNotificationPlay', () => {
        if (!musicStatus.playing) remote.current.togglePlayPause();
      }),
      PlaybackNotificationManager.addEventListener('playbackNotificationPause', () => {
        if (musicStatus.playing) remote.current.togglePlayPause();
      }),
      PlaybackNotificationManager.addEventListener('playbackNotificationNextTrack', () => remote.current.playNext()),
      PlaybackNotificationManager.addEventListener('playbackNotificationPreviousTrack', () => remote.current.playPrevious()),
      PlaybackNotificationManager.addEventListener('playbackNotificationSeekTo', (event) => remote.current.seekTo(event.value)),
      PlaybackNotificationManager.addEventListener('playbackNotificationStop', () => remote.current.stop()),
      PlaybackNotificationManager.addEventListener('playbackNotificationDismissed', () => remote.current.stop()),
    ];
    return () => {
      for (const subscription of subscriptions) subscription?.remove();
      hideNotification();
    };
  }, []);

  // ---- Sleep timer: a number of minutes ------------------------------------
  useEffect(() => {
    if (sleepTimer?.kind !== 'minutes') return;
    // Starts fading early so the music has drifted off by the chosen time.
    const timeoutId = setTimeout(() => {
      setSleepTimer(null);
      void pauseWithFadeAsync(FADE_DURATIONS_MS.sleepOut);
    }, Math.max(0, sleepTimer.endsAtMs - FADE_DURATIONS_MS.sleepOut - Date.now()));
    return () => clearTimeout(timeoutId);
  }, [pauseWithFadeAsync, sleepTimer]);

  const pause = useCallback(() => pauseImmediately(), [pauseImmediately]);

  const musicPlayer = useMemo<MusicPlayer>(
    () => ({
      queue,
      contextLabel,
      isShuffled,
      repeatMode,
      playbackRate,
      sleepTimer,
      playTracks,
      togglePlayPause,
      pause,
      playNext,
      playPrevious,
      skipToIndex,
      seekTo,
      toggleShuffle,
      cycleRepeat,
      setPlaybackRate,
      setSleepTimer,
      stop,
      stemMix,
      toggleStem,
      playOriginalMix,
    }),
    [
      queue,
      contextLabel,
      isShuffled,
      repeatMode,
      playbackRate,
      sleepTimer,
      playTracks,
      togglePlayPause,
      pause,
      playNext,
      playPrevious,
      skipToIndex,
      seekTo,
      toggleShuffle,
      cycleRepeat,
      setPlaybackRate,
      stop,
      stemMix,
      toggleStem,
      playOriginalMix,
    ]
  );

  return (
    <MusicPlayerContext.Provider value={musicPlayer}>
      {children}
      {queue.length > 0 && (
        <View style={styles.hidden} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
          <Audio
            ref={audioRef}
            context={getMusicContext()}
            source={currentSource}
            preload="auto"
            loop={repeatMode === 'one'}
            muted={isStemMode}
            playbackRate={playbackRate}
            preservesPitch
            onLoad={handleLoad}
            onEnded={handleEnded}
            onPositionChange={handlePositionChange}
            onError={handleError}
          />
          {isStemMode &&
            stemSources.map((stem) => (
              <StemAudio
                key={`${currentTrackId}:${stem.stemId}`}
                stem={stem}
                isAudible={stemMix?.enabledStemIds.includes(stem.stemId) ?? true}
                isPlaying={isPlaying}
                playbackRate={playbackRate}
              />
            ))}
        </View>
      )}
    </MusicPlayerContext.Provider>
  );
}

/** Where the main track is now, estimated between its position reports. */
function getMasterSeconds(playbackRate: number): number {
  return estimatePositionSeconds(lastMasterReport.seconds, lastMasterReport.atMs, Date.now(), musicStatus.playing, playbackRate);
}

/**
 * One stem playing beside the (muted) main track. Starts, pauses and seeks
 * with it, and every second checks it hasn't drifted. A stem shorter than
 * the song stops at its end and starts again if the song goes back into it
 * (a seek, or repeat one).
 */
function StemAudio({
  stem,
  isAudible,
  isPlaying,
  playbackRate,
}: {
  stem: PlayerStem;
  isAudible: boolean;
  isPlaying: boolean;
  playbackRate: number;
}) {
  const audioRef = useRef<AudioTagHandle>(null);
  const tagState = useRef({ isLoaded: false, isRunning: false, positionSeconds: 0, reportedAtMs: 0 });
  const durationSeconds = stem.durationMs !== null ? stem.durationMs / 1000 : null;
  const rateRef = useRef(playbackRate);
  useLayoutEffect(() => {
    rateRef.current = playbackRate;
  });

  /** Moves the stem to `seconds` and plays it if the music plays and the stem lasts that long. */
  const syncTo = useCallback(
    (seconds: number) => {
      const handle = audioRef.current;
      if (!handle || !tagState.current.isLoaded) return;
      handle.seekToTime(seconds);
      tagState.current.positionSeconds = seconds;
      tagState.current.reportedAtMs = Date.now();
      const isInside = durationSeconds === null || seconds < durationSeconds - 0.05;
      if (musicStatus.playing && isInside && !tagState.current.isRunning) {
        handle.play();
        tagState.current.isRunning = true;
      }
    },
    [durationSeconds]
  );

  useEffect(() => {
    const stemId = stem.stemId;
    stemSeekers.set(stemId, syncTo);
    return () => {
      stemSeekers.delete(stemId);
      disconnectStem(stemId);
    };
  }, [stem.stemId, syncTo]);

  // Follow play and pause.
  useEffect(() => {
    const handle = audioRef.current;
    if (!handle || !tagState.current.isLoaded) return;
    if (isPlaying) syncTo(getMasterSeconds(rateRef.current));
    else {
      handle.pause();
      tagState.current.isRunning = false;
    }
  }, [isPlaying, syncTo]);

  // While playing, pull the stem back into line (or restart it after its end).
  useEffect(() => {
    if (!isPlaying) return;
    const intervalId = setInterval(() => {
      const handle = audioRef.current;
      if (!handle || !tagState.current.isLoaded) return;
      const masterSeconds = getMasterSeconds(rateRef.current);
      if (!tagState.current.isRunning) {
        syncTo(masterSeconds);
        return;
      }
      const { positionSeconds, reportedAtMs } = tagState.current;
      const stemSeconds = estimatePositionSeconds(positionSeconds, reportedAtMs, Date.now(), true, rateRef.current);
      if (shouldResyncStem(masterSeconds * 1000, stemSeconds * 1000, stem.durationMs)) syncTo(masterSeconds);
    }, STEM_SYNC_INTERVAL_MS);
    return () => clearInterval(intervalId);
  }, [isPlaying, stem.durationMs, syncTo]);

  const handleLoad = useCallback(() => {
    const handle = audioRef.current;
    if (!handle) return;
    routeStemThroughEqualizer(stem.stemId, handle);
    tagState.current.isLoaded = true;
    tagState.current.isRunning = false;
    if (musicStatus.playing) syncTo(getMasterSeconds(rateRef.current));
  }, [stem.stemId, syncTo]);

  const handlePositionChange = useCallback((seconds: number) => {
    tagState.current.positionSeconds = seconds;
    tagState.current.reportedAtMs = Date.now();
  }, []);

  const handleEnded = useCallback(() => {
    tagState.current.isRunning = false;
  }, []);

  return (
    <Audio
      ref={audioRef}
      context={getMusicContext()}
      source={getAudioFileUri(stem.audioPath)}
      preload="auto"
      muted={!isAudible}
      playbackRate={playbackRate}
      preservesPitch
      onLoad={handleLoad}
      onEnded={handleEnded}
      onPositionChange={handlePositionChange}
      onError={(error: Error) => console.warn(`[music] stem ${stem.stemId} failed:`, error)}
    />
  );
}

/** The music player. Must be inside MusicPlayerProvider. */
export function useMusicPlayer(): MusicPlayer {
  const musicPlayer = useContext(MusicPlayerContext);
  if (!musicPlayer) throw new Error('useMusicPlayer must be used inside MusicPlayerProvider');
  return musicPlayer;
}

/** The current track and its index. Doesn't re-render as the position moves. */
export function useCurrentTrack(): { track: MusicTrack | null; index: number } {
  const { queue } = useMusicPlayer();
  const statusIndex = useMusicStatusValue(selectCurrentIndex);
  if (queue.length === 0) return { track: null, index: -1 };
  const index = Math.min(Math.max(statusIndex, 0), queue.length - 1);
  return { track: queue[index], index };
}

/**
 * Position and length of the current track for display. The length is the
 * track's known duration (measured when it was recorded or imported); the
 * time is clamped so the bar never runs past the end.
 */
export function usePlaybackProgress(): { currentSeconds: number; durationSeconds: number; isPlaying: boolean } {
  const status = useMusicStatus();
  const { track } = useCurrentTrack();
  const durationSeconds = (track?.durationMs ?? 0) / 1000;
  const currentSeconds = durationSeconds > 0 ? Math.min(Math.max(status.currentTime, 0), durationSeconds) : Math.max(status.currentTime, 0);
  return { currentSeconds, durationSeconds, isPlaying: status.playing };
}

const styles = StyleSheet.create({
  hidden: { position: 'absolute', width: 0, height: 0, overflow: 'hidden', opacity: 0 },
});
