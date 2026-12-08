/**
 * app/now-playing.tsx
 *
 * The full player, opened from the mini-player: large cover (the file's own
 * artwork if it has one), title and the file's artist, a
 * scrubbable position bar, shuffle / previous / play / next / repeat, then a
 * row of tools: speed (keeps pitch), sleep timer, lyrics and the queue.
 * When the song has a video attached, the Video chip plays it silently behind
 * everything in time with the music, in place of the cover. It is off until
 * the user turns it on, and the choice is remembered (player-preference.ts).
 * Pulling the video down (or tapping it) fades to black and opens it full
 * screen with only the position bar and play / pause; swipe or press back to
 * fade back to the player.
 * Lyrics are the song's own, or else the ones stored in the file.
 * "Practice" opens the song's page, where pitch, A–B loop and the metronome
 * live.
 */

import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { memo, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, Text, useWindowDimensions, View, type ScrollViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatDuration } from '@/core/labels';
import type { MusicTrack, RepeatMode } from '@/engines/music-queue';
import { useAudioMetadata } from '@/hooks/use-audio-metadata';
import { useFragmentVideos } from '@/hooks/use-fragment-videos';
import { useCurrentTrack, useMusicPlayer, usePlaybackProgress, type SleepTimer, useMusicStatus } from '@/hooks/use-music-player';
import { readVideoBackgroundSync, saveVideoBackground } from '@/services/player-preference';
import { BackgroundVideo } from '@/ui/components/background-video';
import { CoverArt } from '@/ui/components/cover-art';
import { ImmersiveVideoControls, VIDEO_SWIPE_DISTANCE, VideoPullArea } from '@/ui/components/immersive-video';
import { OptionSheet, type SheetOption } from '@/ui/components/option-sheet';
import { ProgressBar } from '@/ui/components/progress-bar';
import { SpeedSheet } from '@/ui/components/speed-sheet';
import { Icon, type IconName } from '@/ui/icons';
import { LockableScrollView } from '@/ui/components/lockable-scroll-view';
import { LyricsCard } from '@/ui/components/lyrics-card';
import { TrackDetailsCard } from '@/ui/components/track-details-card';
import { PRESS_SCALE, usePressScale, useReducedMotion } from '@/ui/motion';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SPACING, TYPE } from '@/ui/theme';

/** Sleep timer lengths in minutes. */
const SLEEP_MINUTES = [15, 30, 45, 60] as const;

/** Fade to black before switching between the player and the full-screen video, then fade the new view in. */
const VIDEO_FADE_OUT_MS = 200;
const VIDEO_FADE_IN_MS = 320;

/** Which panel is open under the controls. */
type Panel = 'lyrics' | 'queue';

export default function NowPlayingScreen() {
  const player = useMusicPlayer();
  const status = useMusicStatus();
  const { track, index } = useCurrentTrack();
  const progress = usePlaybackProgress();
  const fileMetadata = useAudioMetadata(track?.audioPath);
  const { width: windowWidth } = useWindowDimensions();
  const [panel, setPanel] = useState<Panel>('lyrics');
  const [openSheet, setOpenSheet] = useState<'speed' | 'timer' | null>(null);
  const videos = useFragmentVideos(track?.fragmentId);
  const [isVideoOn, setIsVideoOn] = useState(readVideoBackgroundSync);
  const [isVideoFullScreen, setIsVideoFullScreen] = useState(false);
  const scrollRef = useRef<ScrollViewInstance>(null);
  const scrollYRef = useRef(0);
  const isReducedMotion = useReducedMotion();
  const [blackout] = useState(() => new Animated.Value(0));
  const isSwitchingViewRef = useRef(false);

  const toggleVideo = () => {
    const isOn = !isVideoOn;
    setIsVideoOn(isOn);
    saveVideoBackground(isOn);
  };

  /** Fades to black, swaps the player and the full-screen video, and fades back in. */
  const switchVideoView = (toFullScreen: boolean) => {
    if (isSwitchingViewRef.current) return;
    if (isReducedMotion) {
      setIsVideoFullScreen(toFullScreen);
      return;
    }
    isSwitchingViewRef.current = true;
    Animated.timing(blackout, { toValue: 1, duration: VIDEO_FADE_OUT_MS, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => {
      setIsVideoFullScreen(toFullScreen);
      Animated.timing(blackout, { toValue: 0, duration: VIDEO_FADE_IN_MS, delay: 40, easing: Easing.out(Easing.quad), useNativeDriver: true }).start(() => {
        isSwitchingViewRef.current = false;
      });
    });
  };

  if (!track) {
    return (
      <SafeAreaView style={[styles.screen, styles.empty]}>
        <Text style={styles.emptyText}>Nothing is playing.</Text>
        <Pressable accessibilityRole="button" onPress={() => router.back()} hitSlop={10}>
          <Text style={styles.link}>Close</Text>
        </Pressable>
      </SafeAreaView>
    );
  }

  const coverSize = Math.min(windowWidth - SPACING.lg * 2, 420);
  // What plays after this one (the first track again when repeating the queue).
  const nextTrack = player.queue[index + 1] ?? (player.repeatMode === 'all' && player.queue.length > 1 ? player.queue[0] : undefined);
  const backgroundVideo = isVideoOn ? videos[0] : undefined;
  const lyrics = track.lyrics ?? fileMetadata?.lyrics ?? null;
  const isShowingFullScreenVideo = isVideoFullScreen && backgroundVideo !== undefined;

  const timerOptions: SheetOption[] = [
    ...SLEEP_MINUTES.map((minutes) => ({
      label: `${minutes} minutes`,
      isSelected: false,
      onSelect: () => player.setSleepTimer({ kind: 'minutes', endsAtMs: Date.now() + minutes * 60_000 }),
    })),
    { label: 'End of this track', isSelected: player.sleepTimer?.kind === 'end-of-track', onSelect: () => player.setSleepTimer({ kind: 'end-of-track' }) },
    { label: 'Off', isSelected: player.sleepTimer === null, onSelect: () => player.setSleepTimer(null) },
  ];

  // Black over everything while switching views; it also hides the video settling into its new size.
  const blackoutLayer = <Animated.View pointerEvents="none" style={[StyleSheet.absoluteFill, styles.blackout, { opacity: blackout }]} />;

  // Kept as one element in both views, so the video doesn't restart when going full screen.
  const videoLayer = backgroundVideo && (
    <BackgroundVideo
      key={backgroundVideo.id}
      videoPath={backgroundVideo.audioPath}
      isPlaying={status.playing}
      currentSeconds={progress.currentSeconds}
      playbackRate={player.playbackRate}
      isFullScreen={isShowingFullScreenVideo}
    />
  );

  if (isShowingFullScreenVideo) {
    return (
      <View style={styles.fullScreenVideo}>
        {videoLayer}
        <ImmersiveVideoControls
          key={track.trackId}
          isPlaying={status.playing}
          currentSeconds={progress.currentSeconds}
          durationSeconds={progress.durationSeconds}
          onSeek={player.seekTo}
          onTogglePlay={player.togglePlayPause}
          onClose={() => switchVideoView(false)}
        />
        {blackoutLayer}
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.screen} edges={['top', 'bottom']}>
      {videoLayer}
      <View style={styles.topBar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close player" onPress={() => router.back()} hitSlop={12} style={styles.topButton}>
          <Icon name="chevron-down" size={28} />
        </Pressable>
        <View style={styles.topCenter}>
          <Text style={TYPE.label}>Playing from</Text>
          <Text style={styles.contextLabel} numberOfLines={1}>
            {player.contextLabel ?? 'Sediment'}
          </Text>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Open the song's page"
          onPress={() => router.push({ pathname: '/fragment/[fragmentId]', params: { fragmentId: track.fragmentId } })}
          hitSlop={12}
          style={styles.topButton}
        >
          <Icon name="more" size={24} />
        </Pressable>
      </View>

      <LockableScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        scrollEventThrottle={32}
        onScroll={(event) => {
          scrollYRef.current = event.nativeEvent.contentOffset.y;
        }}
        onScrollEndDrag={(event) => {
          // iOS lets the page be pulled past the top: that opens the video too.
          if (backgroundVideo && event.nativeEvent.contentOffset.y < -VIDEO_SWIPE_DISTANCE) switchVideoView(true);
        }}
      >
        {backgroundVideo ? (
          // The video shows through here, where the cover would be.
          <VideoPullArea height={coverSize * 0.8} scrollRef={scrollRef} scrollYRef={scrollYRef} onOpen={() => switchVideoView(true)} />
        ) : (
        <View style={styles.coverWrap}>
          <CoverArt
            seed={track.fragmentId}
            musicalKey={track.musicalKey}
            tempoBpm={track.tempoBpm}
            artworkUri={fileMetadata?.artworkUri}
            size={coverSize}
            radius={RADIUS.lg}
          />
        </View>
        )}

        <View style={styles.titleBlock}>
          <Text style={styles.title} numberOfLines={2}>
            {track.title}
          </Text>
          {(track.artist ?? fileMetadata?.artist) && (
            <Text style={styles.artist} numberOfLines={1}>
              {track.artist ?? fileMetadata?.artist}
            </Text>
          )}
          {track.subtitle && <Text style={styles.subtitle}>{track.subtitle}</Text>}
        </View>

        {/* Keyed by track so a seek held on the previous track never carries over. */}
        <ProgressBar key={`progress:${track.trackId}`} currentSeconds={progress.currentSeconds} durationSeconds={progress.durationSeconds} onSeek={player.seekTo} />

        <View style={styles.transport}>
          <TransportButton icon="shuffle" label="Shuffle" isActive={player.isShuffled} onPress={player.toggleShuffle} />
          <TransportButton icon="previous" label="Previous" size={30} onPress={withTick(player.playPrevious)} />
          <PlayButton isPlaying={status.playing} onPress={withTick(player.togglePlayPause)} />
          <TransportButton
            icon="next"
            label="Next"
            size={30}
            onPress={withTick(player.playNext)}
            isDisabled={index >= player.queue.length - 1 && player.repeatMode !== 'all'}
          />
          <TransportButton
            icon={player.repeatMode === 'one' ? 'repeat-one' : 'repeat'}
            label={`Repeat ${player.repeatMode}`}
            isActive={player.repeatMode !== 'off'}
            onPress={player.cycleRepeat}
          />
        </View>

        {panel !== 'queue' && nextTrack && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`Up next: ${nextTrack.title}. Shows the queue.`}
            onPress={() => setPanel('queue')}
            hitSlop={8}
            style={({ pressed }) => [styles.nextPeek, pressed && styles.pressed]}
          >
            <Text style={styles.nextPeekLabel}>Next</Text>
            <Text style={styles.nextPeekTitle} numberOfLines={1}>
              {nextTrack.title}
            </Text>
          </Pressable>
        )}

        <View style={styles.toolRow}>
          <ToolChip icon="speed" label={player.playbackRate === 1 ? 'Speed' : `${player.playbackRate}×`} isActive={player.playbackRate !== 1} onPress={() => setOpenSheet('speed')} />
          <ToolChip icon="timer" label={formatSleepTimer(player.sleepTimer)} isActive={player.sleepTimer !== null} onPress={() => setOpenSheet('timer')} />
          <ToolChip icon="lyrics" label="Lyrics" isActive={panel === 'lyrics'} onPress={() => setPanel('lyrics')} />
          <ToolChip icon="queue" label="Up next" isActive={panel === 'queue'} onPress={() => setPanel('queue')} />
          {videos.length > 0 && <ToolChip icon="video" label="Video" isActive={isVideoOn} onPress={toggleVideo} />}
        </View>

        {panel === 'lyrics' &&
          (lyrics ? (
            <LyricsCard key={`lyrics:${track.trackId}`} lyrics={lyrics} title={track.title} artist={track.artist ?? fileMetadata?.artist ?? null} />
          ) : (
            <View style={styles.panel}>
              <Text style={styles.emptyText}>No lyrics for this song. Add them on its page.</Text>
            </View>
          ))}

        {panel === 'queue' && <UpNextList queue={player.queue} currentIndex={index} repeatMode={player.repeatMode} onSkipTo={player.skipToIndex} />}

        <TrackDetailsCard track={track} fileMetadata={fileMetadata} contextLabel={player.contextLabel} />

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/fragment/[fragmentId]', params: { fragmentId: track.fragmentId } })}
          style={({ pressed }) => [styles.practiceLink, pressed && styles.pressed]}
        >
          <View style={styles.practiceText}>
            <Text style={styles.practiceTitle}>Practice this song</Text>
            <Text style={styles.practiceHint}>Pitch, A–B loop and metronome on the song’s page</Text>
          </View>
          <Icon name="chevron-right" size={20} color={COLORS.textSecondary} />
        </Pressable>
      </LockableScrollView>

      <SpeedSheet isVisible={openSheet === 'speed'} speed={player.playbackRate} onSelect={player.setPlaybackRate} onClose={() => setOpenSheet(null)} />
      <OptionSheet isVisible={openSheet === 'timer'} title="Sleep timer" note="Playback pauses when the timer ends." options={timerOptions} onClose={() => setOpenSheet(null)} />
      {blackoutLayer}
    </SafeAreaView>
  );
}

/**
 * The tracks after the current one. Memoised and given only what it shows,
 * so it stays still while the position ticks (the queue can be a whole library).
 */
const UpNextList = memo(function UpNextList({
  queue,
  currentIndex,
  repeatMode,
  onSkipTo,
}: {
  queue: readonly MusicTrack[];
  currentIndex: number;
  repeatMode: RepeatMode;
  onSkipTo: (index: number) => void;
}) {
  const upNext = queue.slice(currentIndex + 1);
  return (
    <View style={styles.panel}>
      {upNext.length === 0 ? (
        <Text style={styles.emptyText}>{repeatMode === 'all' ? 'The queue starts again after this.' : 'This is the last track.'}</Text>
      ) : (
        upNext.map((queuedTrack, offset) => (
          <Pressable
            key={`${queuedTrack.trackId}-${offset}`}
            accessibilityRole="button"
            onPress={() => onSkipTo(currentIndex + 1 + offset)}
            style={({ pressed }) => [styles.queueRow, pressed && styles.pressed]}
          >
            <CoverArt seed={queuedTrack.fragmentId} musicalKey={queuedTrack.musicalKey} tempoBpm={queuedTrack.tempoBpm} size={40} />
            <View style={styles.queueText}>
              <Text style={styles.queueTitle} numberOfLines={1}>
                {queuedTrack.title}
              </Text>
              {queuedTrack.subtitle && (
                <Text style={styles.queueSubtitle} numberOfLines={1}>
                  {queuedTrack.subtitle}
                </Text>
              )}
            </View>
            <Text style={styles.queueDuration}>{queuedTrack.durationMs !== null ? formatDuration(queuedTrack.durationMs) : ''}</Text>
          </Pressable>
        ))
      )}
    </View>
  );
});

/** Runs `action` with a light haptic tick, for the transport controls. */
function withTick(action: () => void): () => void {
  return () => {
    void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => undefined);
    action();
  };
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

/** The big play/pause button; it gives a little under the thumb. */
function PlayButton({ isPlaying, onPress }: { isPlaying: boolean; onPress: () => void }) {
  const { onPressIn, onPressOut, pressStyle } = usePressScale(PRESS_SCALE.button - 0.05);
  return (
    <AnimatedPressable
      accessibilityRole="button"
      accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
      onPress={onPress}
      onPressIn={onPressIn}
      onPressOut={onPressOut}
      style={[styles.playButton, pressStyle]}
    >
      <Icon name={isPlaying ? 'pause' : 'play'} size={32} color={COLORS.background} />
    </AnimatedPressable>
  );
}

/** "Timer", "Ends 23:40" or "After track". */
function formatSleepTimer(sleepTimer: SleepTimer): string {
  if (sleepTimer === null) return 'Timer';
  if (sleepTimer.kind === 'end-of-track') return 'After track';
  const endsAt = new Date(sleepTimer.endsAtMs);
  return `Until ${endsAt.getHours().toString().padStart(2, '0')}:${endsAt.getMinutes().toString().padStart(2, '0')}`;
}

/** Secondary transport control; shows an accent dot when active. */
function TransportButton({
  icon,
  label,
  onPress,
  isActive = false,
  isDisabled = false,
  size = 24,
}: {
  icon: IconName;
  label: string;
  onPress: () => void;
  isActive?: boolean;
  isDisabled?: boolean;
  size?: number;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ selected: isActive, disabled: isDisabled }}
      onPress={onPress}
      disabled={isDisabled}
      hitSlop={10}
      style={({ pressed }) => [styles.transportButton, (pressed || isDisabled) && styles.dimmed]}
    >
      <Icon name={icon} size={size} color={isActive ? COLORS.accent : COLORS.textPrimary} />
      <View style={[styles.activeDot, !isActive && styles.hidden]} />
    </Pressable>
  );
}

/** Small icon + label button in the tools row. */
function ToolChip({ icon, label, isActive, onPress }: { icon: IconName; label: string; isActive: boolean; onPress: () => void }) {
  const color = isActive ? COLORS.accent : COLORS.textSecondary;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected: isActive }}
      onPress={onPress}
      style={({ pressed }) => [styles.toolChip, pressed && styles.pressed]}
    >
      <Icon name={icon} size={20} color={color} />
      <Text style={[styles.toolLabel, { color }]} numberOfLines={1}>
        {label}
      </Text>
    </Pressable>
  );
}

const PLAY_BUTTON_SIZE = 72;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  fullScreenVideo: { flex: 1, backgroundColor: '#000' },
  blackout: { backgroundColor: '#000' },
  empty: { alignItems: 'center', justifyContent: 'center', gap: SPACING.md },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm },
  topButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  topCenter: { flex: 1, alignItems: 'center', gap: 2 },
  contextLabel: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontWeight: '600' },
  content: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.md },
  coverWrap: { alignItems: 'center', marginTop: SPACING.sm },
  titleBlock: { gap: 4, marginTop: SPACING.md },
  title: { color: COLORS.textPrimary, fontSize: 26, fontWeight: '800', letterSpacing: -0.6 },
  artist: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, opacity: 0.85 },
  subtitle: { color: COLORS.textSecondary, fontSize: FONT_SIZE.bodyLarge, fontFamily: FONT_FAMILY.mono },
  transport: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  transportButton: { width: 48, height: 48, alignItems: 'center', justifyContent: 'center' },
  dimmed: { opacity: 0.4 },
  activeDot: { position: 'absolute', bottom: 2, width: 4, height: 4, borderRadius: 2, backgroundColor: COLORS.accent },
  hidden: { opacity: 0 },
  playButton: {
    width: PLAY_BUTTON_SIZE,
    height: PLAY_BUTTON_SIZE,
    borderRadius: PLAY_BUTTON_SIZE / 2,
    backgroundColor: COLORS.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pressed: { opacity: 0.7 },
  toolRow: { flexDirection: 'row', gap: SPACING.sm, marginTop: SPACING.sm },
  nextPeek: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.sm, paddingHorizontal: SPACING.lg },
  nextPeekLabel: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase' },
  nextPeekTitle: { flexShrink: 1, color: COLORS.textSecondary, fontSize: FONT_SIZE.caption + 1, fontWeight: '600' },
  toolChip: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: SPACING.sm + 2,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
  },
  toolLabel: { fontSize: 11, fontWeight: '600' },
  panel: { backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, padding: SPACING.lg, gap: SPACING.sm },
  emptyText: { color: COLORS.textMuted, fontSize: FONT_SIZE.body, lineHeight: 21 },
  link: { color: COLORS.accent, fontSize: FONT_SIZE.body, fontWeight: '600' },
  queueRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingVertical: SPACING.xs + 2 },
  queueText: { flex: 1 },
  queueTitle: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontWeight: '600' },
  queueSubtitle: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption },
  queueDuration: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  practiceLink: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    paddingVertical: SPACING.md,
    borderTopWidth: HAIRLINE_WIDTH,
    borderTopColor: COLORS.border,
    marginTop: SPACING.sm,
  },
  practiceText: { flex: 1, gap: 2 },
  practiceTitle: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontWeight: '700' },
  practiceHint: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption + 1 },
});
