/**
 * ui/components/immersive-video.tsx
 *
 * Full-screen video for Now Playing, in two parts:
 *
 * - <VideoPullArea>: the space where the cover would be while a song's video
 *   plays behind the player. Pulling it down (or tapping it) opens the full
 *   screen view. Pushing it up scrolls the page as usual.
 * - <ImmersiveVideoControls>: drawn over the full-screen video. Only the
 *   position bar and play / pause. Tap the video to hide or show them;
 *   swipe up or down, or press back, to return to the player.
 *
 * Why the pull area drives the scroll itself: on Android the native scroll
 * view takes any vertical drag, so a plain "pull down" can't be seen from JS.
 * The area holds the scroll lock (as sliders do) and scrolls the page by hand
 * when the finger moves up.
 */

import { StatusBar } from 'expo-status-bar';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { BackHandler, Pressable, StyleSheet, Text, View, type GestureResponderEvent, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useDragScrollLock } from '@/ui/components/lockable-scroll-view';
import { ProgressBar } from '@/ui/components/progress-bar';
import { Icon } from '@/ui/icons';
import { COLORS, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

/** How far (px) a pull must travel to open the full-screen view, or a swipe to close it. */
export const VIDEO_SWIPE_DISTANCE = 70;
/** Movement (px) under which a touch counts as a tap. */
const TAP_SLOP = 10;
/** How long the "how to go back" hint stays up after opening. */
const EXIT_HINT_MS = 3000;

interface VideoPullAreaProps {
  height: number;
  /** The page's scroll view, scrolled by hand when the finger moves up. */
  scrollRef: RefObject<ScrollViewInstance | null>;
  /** The page's current scroll offset. */
  scrollYRef: RefObject<number>;
  onOpen: () => void;
}

/** Where a drag has got to: distance from where it started, and vertical speed (px/ms). */
interface DragDelta {
  dx: number;
  dy: number;
  vy: number;
}

/**
 * Responder props that report a drag as DragDelta. Plain responder props
 * rather than PanResponder, so the handlers always see the latest props.
 */
function useDragResponder(handlers: {
  onGrant?: () => void;
  onMove?: (delta: DragDelta) => void;
  onRelease: (delta: DragDelta) => void;
  onTerminate?: () => void;
}) {
  const dragRef = useRef({ startX: 0, startY: 0, lastY: 0, lastAtMs: 0, vy: 0 });
  const toDelta = (event: GestureResponderEvent): DragDelta => {
    const { pageX, pageY, timestamp } = event.nativeEvent;
    const drag = dragRef.current;
    const elapsedMs = timestamp - drag.lastAtMs;
    if (elapsedMs > 0) drag.vy = (pageY - drag.lastY) / elapsedMs;
    drag.lastY = pageY;
    drag.lastAtMs = timestamp;
    return { dx: pageX - drag.startX, dy: pageY - drag.startY, vy: drag.vy };
  };
  return {
    onStartShouldSetResponder: () => true,
    onResponderTerminationRequest: () => false,
    onResponderGrant: (event: GestureResponderEvent) => {
      const { pageX, pageY, timestamp } = event.nativeEvent;
      dragRef.current = { startX: pageX, startY: pageY, lastY: pageY, lastAtMs: timestamp, vy: 0 };
      handlers.onGrant?.();
    },
    onResponderMove: (event: GestureResponderEvent) => handlers.onMove?.(toDelta(event)),
    onResponderRelease: (event: GestureResponderEvent) => handlers.onRelease(toDelta(event)),
    onResponderTerminate: () => handlers.onTerminate?.(),
  };
}

/** True when a drag barely moved. */
function isTap({ dx, dy }: DragDelta): boolean {
  return Math.abs(dx) < TAP_SLOP && Math.abs(dy) < TAP_SLOP;
}

/** Pull down (or tap) to open the video full screen. */
export function VideoPullArea({ height, scrollRef, scrollYRef, onOpen }: VideoPullAreaProps) {
  const dragLock = useDragScrollLock();
  const [pullDistance, setPullDistance] = useState(0);
  const startScrollYRef = useRef(0);

  const responderProps = useDragResponder({
    onGrant: () => {
      dragLock.begin();
      startScrollYRef.current = scrollYRef.current ?? 0;
    },
    onMove: ({ dy }) => {
      if (dy < 0) {
        scrollRef.current?.scrollTo({ y: startScrollYRef.current - dy, animated: false });
        setPullDistance(0);
      } else if (startScrollYRef.current <= 0) {
        setPullDistance(dy);
      }
    },
    onRelease: (delta) => {
      dragLock.end();
      setPullDistance(0);
      const isPull = delta.dy > VIDEO_SWIPE_DISTANCE && startScrollYRef.current <= 0;
      if (isTap(delta) || isPull) {
        onOpen();
        return;
      }
      // A quick push up keeps the page moving a little, like a normal scroll.
      if (delta.vy < -0.5) scrollRef.current?.scrollTo({ y: startScrollYRef.current - delta.dy - delta.vy * 200, animated: true });
    },
    onTerminate: () => {
      dragLock.end();
      setPullDistance(0);
    },
  });

  const isReady = pullDistance > VIDEO_SWIPE_DISTANCE;
  return (
    <View
      style={[styles.pullArea, { height }]}
      accessible
      accessibilityRole="button"
      accessibilityLabel="Watch the video full screen"
      onAccessibilityTap={onOpen}
      {...responderProps}
    >
      <View style={[styles.pullHint, { transform: [{ translateY: Math.min(pullDistance, VIDEO_SWIPE_DISTANCE * 1.5) / 2 }] }]}>
        <Icon name="chevron-down" size={16} color={COLORS.textPrimary} />
        <Text style={styles.pullHintText}>{isReady ? 'Let go for full screen' : 'Pull down for full screen'}</Text>
      </View>
    </View>
  );
}

interface ImmersiveVideoControlsProps {
  isPlaying: boolean;
  currentSeconds: number;
  durationSeconds: number;
  onSeek: (seconds: number) => void;
  onTogglePlay: () => void;
  onClose: () => void;
}

/** Position bar and play / pause over the full-screen video. */
export function ImmersiveVideoControls({ isPlaying, currentSeconds, durationSeconds, onSeek, onTogglePlay, onClose }: ImmersiveVideoControlsProps) {
  const insets = useSafeAreaInsets();
  const [areControlsShown, setAreControlsShown] = useState(true);
  const [isExitHintShown, setIsExitHintShown] = useState(true);
  const latestRef = useRef({ onClose });
  useEffect(() => {
    latestRef.current = { onClose };
  });

  // Back returns to the player instead of closing it.
  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      latestRef.current.onClose();
      return true;
    });
    return () => subscription.remove();
  }, []);

  useEffect(() => {
    const timeoutId = setTimeout(() => setIsExitHintShown(false), EXIT_HINT_MS);
    return () => clearTimeout(timeoutId);
  }, []);

  const responderProps = useDragResponder({
    onRelease: (delta) => {
      if (Math.abs(delta.dy) > VIDEO_SWIPE_DISTANCE && Math.abs(delta.dy) > Math.abs(delta.dx)) onClose();
      else if (isTap(delta)) setAreControlsShown((shown) => !shown);
    },
  });

  return (
    <View style={StyleSheet.absoluteFill}>
      <StatusBar hidden />
      <View style={styles.gestureLayer} {...responderProps} accessible={false} />
      {isExitHintShown && (
        <View style={[styles.exitHint, { top: insets.top + SPACING.lg }]} pointerEvents="none">
          <Text style={styles.exitHintText}>Swipe up or down to go back</Text>
        </View>
      )}
      {areControlsShown && (
        <View style={[styles.controls, { paddingBottom: insets.bottom + SPACING.lg }]}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={isPlaying ? 'Pause' : 'Play'}
            onPress={onTogglePlay}
            hitSlop={8}
            style={({ pressed }) => [styles.playButton, pressed && styles.pressed]}
          >
            <Icon name={isPlaying ? 'pause' : 'play'} size={24} color={COLORS.background} />
          </Pressable>
          <View style={styles.progress}>
            <ProgressBar currentSeconds={currentSeconds} durationSeconds={durationSeconds} onSeek={onSeek} />
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Back to the player" onPress={onClose} hitSlop={8} style={styles.closeButton}>
            <Icon name="chevron-down" size={24} color={COLORS.textPrimary} />
          </Pressable>
        </View>
      )}
    </View>
  );
}

const PLAY_BUTTON_SIZE = 52;

const styles = StyleSheet.create({
  pullArea: { justifyContent: 'flex-end', alignItems: 'center', paddingBottom: SPACING.sm },
  pullHint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    paddingHorizontal: SPACING.sm + 2,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(0, 0, 0, 0.35)',
  },
  pullHintText: { color: COLORS.textPrimary, fontSize: FONT_SIZE.caption, fontWeight: '600' },
  gestureLayer: { position: 'absolute', top: 0, right: 0, bottom: 0, left: 0 },
  exitHint: { position: 'absolute', alignSelf: 'center', paddingVertical: 6, paddingHorizontal: SPACING.md, borderRadius: RADIUS.pill, backgroundColor: 'rgba(0, 0, 0, 0.5)' },
  exitHintText: { color: '#FFFFFF', fontSize: FONT_SIZE.caption, fontWeight: '600' },
  controls: { position: 'absolute', left: 0, right: 0, bottom: 0, flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingHorizontal: SPACING.lg },
  playButton: {
    width: PLAY_BUTTON_SIZE,
    height: PLAY_BUTTON_SIZE,
    borderRadius: PLAY_BUTTON_SIZE / 2,
    backgroundColor: COLORS.textPrimary,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18, // lines up with the bar, above its time labels
  },
  progress: { flex: 1 },
  closeButton: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center', marginBottom: 18 },
  pressed: { opacity: 0.7 },
});
