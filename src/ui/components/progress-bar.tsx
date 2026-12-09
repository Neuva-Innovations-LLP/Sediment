/**
 * ui/components/progress-bar.tsx
 *
 * A seekable position bar with elapsed and remaining time underneath. Tap or
 * drag anywhere on it to jump; while dragging, the thumb follows the finger
 * and the seek happens on release.
 *
 * After a seek the bar holds the new position until the player reports it.
 * Without that hold, the next status update (still from before the seek)
 * would snap the thumb back for a moment: the "glitch" reported in DEVLOG 018.
 */

import { useEffect, useState } from 'react';
import { StyleSheet, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';

import { formatDuration } from '@/core/labels';
import { useDragScrollLock } from '@/ui/components/lockable-scroll-view';
import { COLORS, FONT_FAMILY, FONT_SIZE, SPACING } from '@/ui/theme';

/** How close (seconds) the player's position must come to a seek target to count as arrived. */
const SEEK_ARRIVAL_TOLERANCE_SECONDS = 1.5;
/** Give up holding a seek target after this long, in case the player never reports it. */
const SEEK_HOLD_TIMEOUT_MS = 2000;

interface ProgressBarProps {
  currentSeconds: number;
  durationSeconds: number;
  onSeek: (seconds: number) => void;
  /** Hides the time labels (mini layouts). */
  hasTimes?: boolean;
  /** Optional A–B loop markers, in seconds. */
  loopStartSeconds?: number | null;
  loopEndSeconds?: number | null;
}

/** Scrubbable progress bar. */
export function ProgressBar({ currentSeconds, durationSeconds, onSeek, hasTimes = true, loopStartSeconds = null, loopEndSeconds = null }: ProgressBarProps) {
  const [width, setWidth] = useState(0);
  const dragLock = useDragScrollLock();
  const [dragRatio, setDragRatio] = useState<number | null>(null);
  const [pendingSeekSeconds, setPendingSeekSeconds] = useState<number | null>(null);
  const safeCurrentSeconds = Math.min(Math.max(currentSeconds, 0), durationSeconds > 0 ? durationSeconds : currentSeconds);
  const isHoldingSeek = pendingSeekSeconds !== null && Math.abs(safeCurrentSeconds - pendingSeekSeconds) > SEEK_ARRIVAL_TOLERANCE_SECONDS;
  const shownSeconds = isHoldingSeek && pendingSeekSeconds !== null ? pendingSeekSeconds : safeCurrentSeconds;

  // Stop holding after a while, in case the player never reports the target.
  useEffect(() => {
    if (pendingSeekSeconds === null) return;
    const timeoutId = setTimeout(() => setPendingSeekSeconds(null), SEEK_HOLD_TIMEOUT_MS);
    return () => clearTimeout(timeoutId);
  }, [pendingSeekSeconds]);
  const playedRatio = durationSeconds > 0 ? Math.min(1, shownSeconds / durationSeconds) : 0;
  const shownRatio = dragRatio ?? playedRatio;

  const ratioFromEvent = (event: GestureResponderEvent) => (width > 0 ? Math.min(1, Math.max(0, event.nativeEvent.locationX / width)) : 0);
  const toPercent = (seconds: number) => `${durationSeconds > 0 ? Math.min(100, (seconds / durationSeconds) * 100) : 0}%` as const;

  return (
    <View style={styles.wrapper}>
      <View
        style={styles.hitArea}
        onLayout={(event: LayoutChangeEvent) => setWidth(event.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => durationSeconds > 0}
        onMoveShouldSetResponder={() => durationSeconds > 0}
        onResponderTerminationRequest={() => false}
        onResponderGrant={(event) => {
          dragLock.begin();
          setDragRatio(ratioFromEvent(event));
        }}
        onResponderMove={(event) => setDragRatio(ratioFromEvent(event))}
        onResponderRelease={(event) => {
          dragLock.end();
          const targetSeconds = ratioFromEvent(event) * durationSeconds;
          setPendingSeekSeconds(targetSeconds);
          onSeek(targetSeconds);
          setDragRatio(null);
        }}
        onResponderTerminate={() => {
          dragLock.end();
          setDragRatio(null);
        }}
        accessibilityRole="adjustable"
        accessibilityLabel="Playback position"
        accessibilityValue={{ min: 0, max: Math.round(durationSeconds), now: Math.round(currentSeconds) }}
      >
        <View style={styles.track}>
          {loopStartSeconds !== null && loopEndSeconds !== null && (
            <View style={[styles.loopRange, { left: toPercent(loopStartSeconds), width: `${Math.max(0, ((loopEndSeconds - loopStartSeconds) / Math.max(durationSeconds, 1)) * 100)}%` }]} />
          )}
          <View style={[styles.fill, { width: `${shownRatio * 100}%` }]} />
        </View>
        <View style={[styles.thumb, { left: `${shownRatio * 100}%` }, dragRatio !== null && styles.thumbActive]} />
      </View>
      {hasTimes && (
        <View style={styles.timeRow}>
          <Text style={styles.time}>{formatDuration(shownRatio * durationSeconds * 1000)}</Text>
          <Text style={styles.time}>-{formatDuration(Math.max(0, durationSeconds - shownRatio * durationSeconds) * 1000)}</Text>
        </View>
      )}
    </View>
  );
}

const THUMB_SIZE = 12;

const styles = StyleSheet.create({
  wrapper: { gap: SPACING.xs },
  hitArea: { paddingVertical: SPACING.md, justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, backgroundColor: COLORS.surfaceRaised, overflow: 'hidden' },
  fill: { position: 'absolute', left: 0, top: 0, bottom: 0, backgroundColor: COLORS.textPrimary },
  loopRange: { position: 'absolute', top: 0, bottom: 0, backgroundColor: COLORS.accent, opacity: 0.45 },
  thumb: {
    position: 'absolute',
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    marginLeft: -THUMB_SIZE / 2,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: COLORS.textPrimary,
  },
  thumbActive: { transform: [{ scale: 1.4 }] },
  timeRow: { flexDirection: 'row', justifyContent: 'space-between' },
  time: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
});
