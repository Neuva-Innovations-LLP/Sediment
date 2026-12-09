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
 * From the title down, the video fades into the theme's background colour
 * so the controls stay readable. Pulling the video down (or tapping it)
 * opens it full screen with only the position bar and play / pause; swipe
 * or press back to return to the player.
 * Lyrics are the song's own, or else the ones stored in the file. Synced
 * lyrics light up the line being sung (ui/components/lyrics-card.tsx).
 * "Practice" opens the song's page, where pitch, A–B loop and the metronome
 * live.
 *
 * Layout (0.1.2): the first screen holds only the cover or video, the
 * controls and the option chips, sized to the screen; lyrics, the queue and
 * the song's details start below it and are reached by scrolling (or by the
 * Lyrics / Up next chips, which scroll there).
 *
 * Stems (0.1.2): when the song has stems and the video is off, a small
 * button per stem sits on each side of the cover. Tapping one switches the
 * song from its mixed file to its stems with that one off; each tap then
 * turns a stem on or off. "Full mix" goes back to the song's own file.
 */

import * as Haptics from 'expo-haptics';
import { router } from 'expo-router';
import { memo, useRef, useState } from 'react';
import { Animated, Pressable, StyleSheet, Text, useWindowDimensions, View, type ScrollViewInstance, type ViewInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { formatDuration } from '@/core/labels';
import type { MusicTrack, RepeatMode } from '@/engines/music-queue';
import { useAudioMetadata } from '@/hooks/use-audio-metadata';
import { getStemButtonLabel, isStemAudible, splitStemsForSides } from '@/engines/stem-mix';
import { useFragmentStems, useFragmentVideos } from '@/hooks/use-fragment-videos';
import { useCurrentTrack, useMusicPlayer, usePlaybackProgress, type PlayerStem, type SleepTimer, useMusicStatus } from '@/hooks/use-music-player';
import { readVideoBackgroundSync, saveVideoBackground } from '@/services/player-preference';
import { BackgroundVideo } from '@/ui/components/background-video';
import { CoverArt } from '@/ui/components/cover-art';
import { ImmersiveVideoControls, VIDEO_SWIPE_DISTANCE, VideoPullArea } from '@/ui/components/immersive-video';
import { OptionSheet, type SheetOption } from '@/ui/components/option-sheet';
import { ProgressBar } from '@/ui/components/progress-bar';
import { SpeedSheet } from '@/ui/components/speed-sheet';
import { SupportBadge } from '@/ui/components/support-badge';
import { Icon, type IconName } from '@/ui/icons';
import { LockableScrollView } from '@/ui/components/lockable-scroll-view';
import { LyricsCard } from '@/ui/components/lyrics-card';
import { TrackDetailsCard } from '@/ui/components/track-details-card';
import { PRESS_SCALE, usePressScale } from '@/ui/motion';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SPACING, TYPE } from '@/ui/theme';

/** Sleep timer lengths in minutes. */
const SLEEP_MINUTES = [15, 30, 45, 60] as const;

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
  const titleRef = useRef<ViewInstance>(null);
  /** Where the song's title sits on screen (unscrolled); the video's gradient starts there. */
  const [titleTop, setTitleTop] = useState<number | null>(null);
  const stems = useFragmentStems(track?.fragmentId);
  /** Height of the scrolling area, and of the controls block: the first screen is sized from them. */
  const [viewportHeight, setViewportHeight] = useState(0);
  const [controlsHeight, setControlsHeight] = useState(0);
  /** Where the lyrics / queue panel starts in the page, for the chips to scroll to. */
  const panelTopRef = useRef(0);

  const toggleVideo = () => {
    const isOn = !isVideoOn;
    setIsVideoOn(isOn);
    saveVideoBackground(isOn);
  };

  const switchVideoView = (toFullScreen: boolean) => setIsVideoFullScreen(toFullScreen);

  /** Shows a panel and scrolls down to it (it sits below the first screen). */
  const openPanel = (nextPanel: Panel) => {
    setPanel(nextPanel);
    scrollRef.current?.scrollTo({ y: Math.max(0, panelTopRef.current - SPACING.md), animated: true });
  };

  const openLyricSync = () => {
    if (!track) return;
    router.push({ pathname: '/lyrics-sync/[fragmentId]', params: { fragmentId: track.fragmentId } });
  };

  /** Measures the title's place on screen, allowing for how far the page is scrolled. */
  const measureTitle = () => {
    titleRef.current?.measureInWindow((_x, y) => setTitleTop(y + scrollYRef.current));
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

  // Takes have their own timing and no stems: synced lyrics and stems belong to the song's main recording.
  const isMainRecording = track.detail === null;
  const backgroundVideoCandidate = isVideoOn ? videos[0] : undefined;
  const playerStems: PlayerStem[] =
    isMainRecording && !backgroundVideoCandidate
      ? stems.map((stem) => ({ stemId: stem.id, label: stem.label, audioPath: stem.audioPath, durationMs: stem.durationMs }))
      : [];
  const hasStemButtons = playerStems.length > 0;
  const availableWidth = windowWidth - SPACING.lg * 2 - (hasStemButtons ? (STEM_COLUMN_WIDTH + SPACING.sm) * 2 : 0);
  // The top of the first screen: whatever the controls leave free (at least a usable minimum).
  const measuredTopHeight = viewportHeight > 0 && controlsHeight > 0 ? viewportHeight - controlsHeight - SPACING.md : 0;
  const coverSize = Math.max(
    MIN_COVER_SIZE,
    Math.min(availableWidth, 420, measuredTopHeight > 0 ? measuredTopHeight - SPACING.sm * 2 : Number.POSITIVE_INFINITY)
  );
  const topAreaHeight = Math.max(measuredTopHeight, coverSize + SPACING.sm * 2);
  // What plays after this one (the first track again when repeating the queue).
  const nextTrack = player.queue[index + 1] ?? (player.repeatMode === 'all' && player.queue.length > 1 ? player.queue[0] : undefined);
  const backgroundVideo = backgroundVideoCandidate;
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

  // Kept as one element in both views, so the video doesn't restart when going full screen.
  const videoLayer = backgroundVideo && (
    <BackgroundVideo
      key={backgroundVideo.id}
      videoPath={backgroundVideo.audioPath}
      isPlaying={status.playing}
      currentSeconds={progress.currentSeconds}
      playbackRate={player.playbackRate}
      isFullScreen={isShowingFullScreenVideo}
      scrimTop={titleTop}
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
        onLayout={(event) => setViewportHeight(event.nativeEvent.layout.height)}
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
          <VideoPullArea height={topAreaHeight} scrollRef={scrollRef} scrollYRef={scrollYRef} onOpen={() => switchVideoView(true)} />
        ) : (
          <View style={[styles.coverRow, { height: topAreaHeight }]}>
            {hasStemButtons && (
              <StemColumn stems={splitStemsForSides(playerStems).left} allStems={playerStems} trackId={track.trackId} />
            )}
            <View style={styles.coverWrap}>
              <CoverArt
                seed={track.fragmentId}
                musicalKey={track.musicalKey}
                tempoBpm={track.tempoBpm}
                artworkUri={fileMetadata?.artworkUri}
                size={coverSize}
                radius={RADIUS.lg}
              />
              {player.stemMix?.trackId === track.trackId && (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Playing stems. Go back to the full mix."
                  onPress={player.playOriginalMix}
                  hitSlop={8}
                  style={({ pressed }) => [styles.fullMixPill, pressed && styles.pressed]}
                >
                  <Icon name="repeat" size={14} color={COLORS.textPrimary} />
                  <Text style={styles.fullMixText}>Stems · Full mix</Text>
                </Pressable>
              )}
            </View>
            {hasStemButtons && (
              <StemColumn stems={splitStemsForSides(playerStems).right} allStems={playerStems} trackId={track.trackId} />
            )}
          </View>
        )}

        <View style={styles.controlsBlock} onLayout={(event) => setControlsHeight(event.nativeEvent.layout.height)}>
        <View ref={titleRef} style={styles.titleBlock} onLayout={measureTitle}>
          <Text style={styles.title} numberOfLines={2}>
            {track.title}
          </Text>
          {(track.artist ?? fileMetadata?.artist) && (
            <Text style={styles.artist} numberOfLines={1}>
              {track.artist ?? fileMetadata?.artist}
            </Text>
          )}
          {track.subtitle && <Text style={styles.subtitle} numberOfLines={1}>{track.subtitle}</Text>}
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

        {/* Always takes its line, so the first screen doesn't jump when the queue ends. */}
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={nextTrack ? `Up next: ${nextTrack.title}. Shows the queue.` : 'Nothing comes next.'}
          onPress={() => openPanel('queue')}
          disabled={!nextTrack}
          hitSlop={8}
          style={({ pressed }) => [styles.nextPeek, !nextTrack && styles.hidden, pressed && styles.pressed]}
        >
          <Text style={styles.nextPeekLabel}>Next</Text>
          <Text style={styles.nextPeekTitle} numberOfLines={1}>
            {nextTrack?.title ?? ' '}
          </Text>
        </Pressable>

        <View style={styles.toolRow}>
          <ToolChip icon="speed" label={player.playbackRate === 1 ? 'Speed' : `${player.playbackRate}×`} isActive={player.playbackRate !== 1} onPress={() => setOpenSheet('speed')} />
          <ToolChip icon="timer" label={formatSleepTimer(player.sleepTimer)} isActive={player.sleepTimer !== null} onPress={() => setOpenSheet('timer')} />
          <ToolChip icon="lyrics" label="Lyrics" isActive={panel === 'lyrics'} onPress={() => openPanel('lyrics')} />
          <ToolChip icon="queue" label="Up next" isActive={panel === 'queue'} onPress={() => openPanel('queue')} />
          {videos.length > 0 && <ToolChip icon="video" label="Video" isActive={isVideoOn} onPress={toggleVideo} />}
        </View>
        </View>

        <View
          onLayout={(event) => {
            panelTopRef.current = event.nativeEvent.layout.y;
          }}
        />
        {panel === 'lyrics' &&
          (lyrics ? (
            <LyricsCard
              key={`lyrics:${track.trackId}`}
              lyrics={lyrics}
              title={track.title}
              artist={track.artist ?? fileMetadata?.artist ?? null}
              syncedLyrics={isMainRecording ? track.syncedLyrics : null}
              positionSeconds={progress.currentSeconds}
              onSeek={player.seekTo}
              onSync={isMainRecording && track.lyrics ? openLyricSync : undefined}
            />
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
        <SupportBadge place="player" />
      </LockableScrollView>

      <SpeedSheet isVisible={openSheet === 'speed'} speed={player.playbackRate} onSelect={player.setPlaybackRate} onClose={() => setOpenSheet(null)} />
      <OptionSheet isVisible={openSheet === 'timer'} title="Sleep timer" note="Playback pauses when the timer ends." options={timerOptions} onClose={() => setOpenSheet(null)} />
    </SafeAreaView>
  );
}

/** A column of stem buttons beside the cover. */
function StemColumn({ stems, allStems, trackId }: { stems: PlayerStem[]; allStems: PlayerStem[]; trackId: string }) {
  const player = useMusicPlayer();
  return (
    <View style={styles.stemColumn}>
      {stems.map((stem) => {
        const stemIndex = allStems.indexOf(stem);
        const isAudible = isStemAudible(player.stemMix, trackId, stem.stemId);
        const name = stem.label ?? `Stem ${stemIndex + 1}`;
        return (
          <Pressable
            key={stem.stemId}
            accessibilityRole="switch"
            accessibilityState={{ checked: isAudible }}
            accessibilityLabel={`${name}, ${isAudible ? 'on' : 'off'}`}
            accessibilityHint={player.stemMix ? undefined : 'Switches the song to its stems'}
            onPress={withTick(() => player.toggleStem(allStems, stem.stemId))}
            hitSlop={4}
            style={({ pressed }) => [styles.stemButton, isAudible ? styles.stemButtonOn : styles.stemButtonOff, pressed && styles.pressed]}
          >
            <Text style={[styles.stemButtonLabel, isAudible ? styles.stemButtonLabelOn : styles.stemButtonLabelOff]} numberOfLines={1}>
              {getStemButtonLabel(stem.label, stemIndex)}
            </Text>
          </Pressable>
        );
      })}
    </View>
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
/** Width of each column of stem buttons beside the cover. */
const STEM_COLUMN_WIDTH = 52;
/** The cover never gets smaller than this, even on short screens. */
const MIN_COVER_SIZE = 160;

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  fullScreenVideo: { flex: 1, backgroundColor: '#000' },
  empty: { alignItems: 'center', justifyContent: 'center', gap: SPACING.md },
  topBar: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm },
  topButton: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  topCenter: { flex: 1, alignItems: 'center', gap: 2 },
  contextLabel: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontWeight: '600' },
  content: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.md },
  coverRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: SPACING.sm },
  coverWrap: { alignItems: 'center', justifyContent: 'center' },
  controlsBlock: { gap: SPACING.md },
  stemColumn: { width: STEM_COLUMN_WIDTH, gap: SPACING.sm, alignItems: 'center', justifyContent: 'center' },
  stemButton: {
    width: STEM_COLUMN_WIDTH,
    height: 40,
    borderRadius: RADIUS.md,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1.5,
    paddingHorizontal: 2,
  },
  stemButtonOn: { backgroundColor: COLORS.accent, borderColor: COLORS.accent },
  stemButtonOff: { backgroundColor: 'transparent', borderColor: COLORS.border },
  stemButtonLabel: { fontSize: 12, fontWeight: '800' },
  stemButtonLabelOn: { color: COLORS.onAccent },
  stemButtonLabelOff: { color: COLORS.textMuted },
  fullMixPill: {
    position: 'absolute',
    bottom: SPACING.sm,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.xs + 2,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(0,0,0,0.6)',
  },
  fullMixText: { color: COLORS.textPrimary, fontSize: FONT_SIZE.caption, fontWeight: '700' },
  titleBlock: { gap: 4 },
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
