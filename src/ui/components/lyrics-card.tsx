/**
 * ui/components/lyrics-card.tsx
 *
 * Lyrics in Now Playing, two ways:
 * - Compact: a card tinted with the accent showing the first few lines,
 *   fading out at the bottom. Tap it (or "Expand") for the full view.
 * - Full: a full-screen view in the same tint with large lines. The lines
 *   fade in one after another as it opens, and the top and bottom edges fade
 *   into the background so lines drift in and out as you scroll.
 * Synced lyrics (0.1.2, engines/lyric-sync.ts): when the song has line
 * times, the line being sung is lit and the others dimmed. The compact card
 * shows the lines around it; the full view scrolls with the song (pausing
 * for a few seconds after the user scrolls it) and tapping a line plays the
 * song from there. Without times, a "Sync" pill opens the sync screen.
 */

import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, Text, View, type ScrollViewInstance } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { getReadableTextColor, mixHexColors } from '@/core/colors';
import { getActiveLineIndex, parseSyncedLyrics, type TimedLyricLine } from '@/engines/lyric-sync';
import { Icon } from '@/ui/icons';
import { useReducedMotion } from '@/ui/motion';
import { COLORS, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

interface LyricsCardProps {
  lyrics: string;
  title: string;
  artist: string | null;
  /** LRC text with line times, or null when the song isn't synced. */
  syncedLyrics?: string | null;
  /** Playback position, for synced lyrics. */
  positionSeconds?: number;
  /** Plays the song from a time (tapping a synced line). */
  onSeek?: (seconds: number) => void;
  /** Opens the sync screen; shown as a pill when the lyrics aren't synced. */
  onSync?: () => void;
}

/** Lines light up this much early, so the eye is on the line as it is sung. */
const SYNC_LEAD_MS = 250;
/** After the user scrolls the full view, it waits this long before following the song again. */
const MANUAL_SCROLL_HOLD_MS = 4000;
/** The active line sits this far down the full view. */
const ACTIVE_LINE_TOP_RATIO = 0.3;

/** Lines shown in the compact card. */
const COMPACT_LINE_COUNT = 6;
/** Height of the fades at the edges. */
const COMPACT_FADE_HEIGHT = 56;
const FULL_FADE_HEIGHT = 72;
/** How long the lines take to fade in, and the gap between one line and the next. */
const LINE_FADE_MS = 360;
const LINE_STAGGER_MS = 45;
/** Lines after this many appear together, so long lyrics don't keep you waiting. */
const STAGGERED_LINE_COUNT = 14;

/** The card's colour: the surface with some accent mixed in, and readable text on it. */
const CARD_COLOR = mixHexColors(COLORS.surface, COLORS.accent, 0.28);
const CARD_TEXT_COLOR = getReadableTextColor(CARD_COLOR, '#170A03', '#FFFFFF');

/** Compact lyrics card that opens the full view. */
export function LyricsCard({ lyrics, title, artist, syncedLyrics = null, positionSeconds = 0, onSeek, onSync }: LyricsCardProps) {
  const [isFullOpen, setIsFullOpen] = useState(false);
  const timedLines = useMemo(() => parseSyncedLyrics(syncedLyrics), [syncedLyrics]);
  if (timedLines.length > 0) {
    const activeIndex = getActiveLineIndex(timedLines, positionSeconds * 1000 + SYNC_LEAD_MS);
    return (
      <>
        <SyncedCompact timedLines={timedLines} activeIndex={activeIndex} onOpen={() => setIsFullOpen(true)} />
        {isFullOpen && (
          <FullSyncedLyrics
            timedLines={timedLines}
            activeIndex={activeIndex}
            title={title}
            artist={artist}
            onSeek={onSeek}
            onClose={() => setIsFullOpen(false)}
          />
        )}
      </>
    );
  }
  return <PlainLyricsCard lyrics={lyrics} title={title} artist={artist} onSync={onSync} isFullOpen={isFullOpen} setIsFullOpen={setIsFullOpen} />;
}

/** Untimed lyrics: the first lines, and the full view. */
function PlainLyricsCard({
  lyrics,
  title,
  artist,
  onSync,
  isFullOpen,
  setIsFullOpen,
}: {
  lyrics: string;
  title: string;
  artist: string | null;
  onSync?: () => void;
  isFullOpen: boolean;
  setIsFullOpen: (isOpen: boolean) => void;
}) {
  const lines = lyrics.trim().split(/\r?\n/);
  const isLonger = lines.length > COMPACT_LINE_COUNT;

  return (
    <>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="Lyrics. Opens the full lyrics."
        onPress={() => setIsFullOpen(true)}
        style={({ pressed }) => [styles.card, pressed && styles.pressed]}
      >
        <View style={styles.cardHeader}>
          <Text style={[styles.cardLabel, { color: CARD_TEXT_COLOR }]}>Lyrics</Text>
          {onSync && (
            <Pressable accessibilityRole="button" accessibilityLabel="Sync the lyrics to the song" onPress={onSync} hitSlop={8} style={styles.expandPill}>
              <Icon name="timer" size={13} color={CARD_TEXT_COLOR} />
              <Text style={[styles.expandText, { color: CARD_TEXT_COLOR }]}>Sync</Text>
            </Pressable>
          )}
          <View style={styles.expandPill}>
            <Text style={[styles.expandText, { color: CARD_TEXT_COLOR }]}>Expand</Text>
            <Icon name="chevron-right" size={14} color={CARD_TEXT_COLOR} />
          </View>
        </View>
        <View>
          <Text style={[styles.compactLyrics, { color: CARD_TEXT_COLOR }]} numberOfLines={COMPACT_LINE_COUNT}>
            {lines.slice(0, COMPACT_LINE_COUNT).join('\n')}
          </Text>
          {isLonger && <EdgeFade color={CARD_COLOR} height={COMPACT_FADE_HEIGHT} edge="bottom" />}
        </View>
      </Pressable>
      {isFullOpen && <FullLyrics lines={lines} title={title} artist={artist} onClose={() => setIsFullOpen(false)} />}
    </>
  );
}

/** Full-screen lyrics. Mounted only while open. */
function FullLyrics({ lines, title, artist, onClose }: { lines: string[]; title: string; artist: string | null; onClose: () => void }) {
  const insets = useSafeAreaInsets();
  const isReduced = useReducedMotion();
  const [revealProgress] = useState(() => new Animated.Value(isReduced ? 1 : 0));
  const staggeredCount = Math.min(lines.length, STAGGERED_LINE_COUNT);
  const totalMs = LINE_FADE_MS + staggeredCount * LINE_STAGGER_MS;

  useEffect(() => {
    if (isReduced) return;
    Animated.timing(revealProgress, { toValue: 1, duration: totalMs, easing: Easing.linear, useNativeDriver: true }).start();
  }, [isReduced, revealProgress, totalMs]);

  /** Each line fades and rises in its own slice of the reveal. */
  const lineStyle = (lineIndex: number) => {
    const startMs = Math.min(lineIndex, staggeredCount) * LINE_STAGGER_MS;
    const inputRange = [startMs / totalMs, Math.min((startMs + LINE_FADE_MS) / totalMs, 1)];
    return {
      opacity: revealProgress.interpolate({ inputRange, outputRange: [0, 1], extrapolate: 'clamp' }),
      transform: [{ translateY: revealProgress.interpolate({ inputRange, outputRange: [10, 0], extrapolate: 'clamp' }) }],
    };
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.full, { paddingTop: insets.top }]}>
        <View style={styles.fullHeader}>
          <View style={styles.fullHeaderText}>
            <Text style={[styles.fullTitle, { color: CARD_TEXT_COLOR }]} numberOfLines={1}>
              {title}
            </Text>
            {artist && (
              <Text style={[styles.fullArtist, { color: CARD_TEXT_COLOR }]} numberOfLines={1}>
                {artist}
              </Text>
            )}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close lyrics" onPress={onClose} hitSlop={12} style={styles.closeButton}>
            <Icon name="chevron-down" size={26} color={CARD_TEXT_COLOR} />
          </Pressable>
        </View>

        <View style={styles.fullBody}>
          <ScrollView contentContainerStyle={[styles.fullContent, { paddingBottom: insets.bottom + FULL_FADE_HEIGHT * 1.5 }]} showsVerticalScrollIndicator={false}>
            {lines.map((line, lineIndex) =>
              line.trim() === '' ? (
                <View key={lineIndex} style={styles.stanzaGap} />
              ) : (
                <Animated.Text key={lineIndex} style={[styles.fullLine, { color: CARD_TEXT_COLOR }, lineStyle(lineIndex)]} selectable>
                  {line}
                </Animated.Text>
              )
            )}
          </ScrollView>
          <EdgeFade color={CARD_COLOR} height={FULL_FADE_HEIGHT} edge="top" />
          <EdgeFade color={CARD_COLOR} height={FULL_FADE_HEIGHT} edge="bottom" />
        </View>
      </View>
    </Modal>
  );
}

/** Synced lyrics in the card: the line being sung and the next few. */
function SyncedCompact({ timedLines, activeIndex, onOpen }: { timedLines: TimedLyricLine[]; activeIndex: number; onOpen: () => void }) {
  const firstShown = Math.max(0, Math.min(activeIndex - 1, timedLines.length - COMPACT_LINE_COUNT));
  const shownLines = timedLines.slice(firstShown, firstShown + COMPACT_LINE_COUNT);
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`Lyrics, synced. Now: ${timedLines[activeIndex]?.text ?? 'intro'}. Opens the full lyrics.`}
      onPress={onOpen}
      style={({ pressed }) => [styles.card, pressed && styles.pressed]}
    >
      <View style={styles.cardHeader}>
        <Text style={[styles.cardLabel, { color: CARD_TEXT_COLOR }]}>Lyrics</Text>
        <View style={styles.expandPill}>
          <Text style={[styles.expandText, { color: CARD_TEXT_COLOR }]}>Expand</Text>
          <Icon name="chevron-right" size={14} color={CARD_TEXT_COLOR} />
        </View>
      </View>
      <View style={styles.syncedLines}>
        {shownLines.map((line, offset) => {
          const lineIndex = firstShown + offset;
          return (
            <Text
              key={`${lineIndex}:${line.timeMs}`}
              style={[styles.compactSyncedLine, { color: CARD_TEXT_COLOR }, lineIndex === activeIndex ? styles.lineActive : styles.lineInactive]}
              numberOfLines={2}
            >
              {line.text || '♪'}
            </Text>
          );
        })}
      </View>
      <EdgeFade color={CARD_COLOR} height={COMPACT_FADE_HEIGHT * 0.6} edge="bottom" />
    </Pressable>
  );
}

/** Full-screen synced lyrics that follow the song. */
function FullSyncedLyrics({
  timedLines,
  activeIndex,
  title,
  artist,
  onSeek,
  onClose,
}: {
  timedLines: TimedLyricLine[];
  activeIndex: number;
  title: string;
  artist: string | null;
  onSeek?: (seconds: number) => void;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const isReduced = useReducedMotion();
  const scrollRef = useRef<ScrollViewInstance>(null);
  const lineOffsets = useRef<number[]>([]);
  const [viewHeight, setViewHeight] = useState(0);
  const holdUntilMs = useRef(0);

  // Follow the song, unless the user scrolled a moment ago.
  useEffect(() => {
    if (Date.now() < holdUntilMs.current || viewHeight === 0) return;
    const offset = lineOffsets.current[Math.max(activeIndex, 0)];
    if (offset === undefined) return;
    scrollRef.current?.scrollTo({ y: Math.max(0, offset - viewHeight * ACTIVE_LINE_TOP_RATIO), animated: !isReduced });
  }, [activeIndex, isReduced, viewHeight]);

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <View style={[styles.full, { paddingTop: insets.top }]}>
        <View style={styles.fullHeader}>
          <View style={styles.fullHeaderText}>
            <Text style={[styles.fullTitle, { color: CARD_TEXT_COLOR }]} numberOfLines={1}>
              {title}
            </Text>
            {artist && (
              <Text style={[styles.fullArtist, { color: CARD_TEXT_COLOR }]} numberOfLines={1}>
                {artist}
              </Text>
            )}
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Close lyrics" onPress={onClose} hitSlop={12} style={styles.closeButton}>
            <Icon name="chevron-down" size={26} color={CARD_TEXT_COLOR} />
          </Pressable>
        </View>
        <View style={styles.fullBody} onLayout={(event) => setViewHeight(event.nativeEvent.layout.height)}>
          <ScrollView
            ref={scrollRef}
            contentContainerStyle={[styles.fullContent, { paddingBottom: insets.bottom + viewHeight * 0.6 }]}
            showsVerticalScrollIndicator={false}
            onScrollBeginDrag={() => {
              holdUntilMs.current = Date.now() + MANUAL_SCROLL_HOLD_MS;
            }}
            onMomentumScrollEnd={() => {
              holdUntilMs.current = Date.now() + MANUAL_SCROLL_HOLD_MS;
            }}
          >
            {timedLines.map((line, lineIndex) => (
              <SyncedLine
                key={`${lineIndex}:${line.timeMs}`}
                text={line.text}
                state={lineIndex === activeIndex ? 'active' : lineIndex < activeIndex ? 'past' : 'coming'}
                onPress={
                  onSeek
                    ? () => {
                        holdUntilMs.current = 0;
                        onSeek(line.timeMs / 1000);
                      }
                    : undefined
                }
                onMeasured={(y) => {
                  lineOffsets.current[lineIndex] = y;
                }}
              />
            ))}
          </ScrollView>
          <EdgeFade color={CARD_COLOR} height={FULL_FADE_HEIGHT} edge="top" />
          <EdgeFade color={CARD_COLOR} height={FULL_FADE_HEIGHT} edge="bottom" />
        </View>
      </View>
    </Modal>
  );
}

/** One line of the full synced view. Memoised: only lines whose state changes redraw as the song plays. */
const SyncedLine = memo(function SyncedLine({
  text,
  state,
  onPress,
  onMeasured,
}: {
  text: string;
  state: 'past' | 'active' | 'coming';
  onPress?: () => void;
  onMeasured: (y: number) => void;
}) {
  return (
    <Pressable
      accessibilityRole={onPress ? 'button' : 'text'}
      accessibilityLabel={onPress ? `${text}. Plays from this line.` : text}
      onPress={onPress}
      onLayout={(event) => onMeasured(event.nativeEvent.layout.y)}
      style={styles.syncedLineRow}
    >
      <Text style={[styles.fullLine, { color: CARD_TEXT_COLOR }, state === 'active' ? styles.lineActive : state === 'past' ? styles.linePast : styles.lineInactive]}>
        {text || '♪'}
      </Text>
    </Pressable>
  );
}, (previous, next) => previous.text === next.text && previous.state === next.state && !!previous.onPress === !!next.onPress);

/** A gradient from `color` to transparent along one edge, laid over text so it fades out. */
function EdgeFade({ color, height, edge }: { color: string; height: number; edge: 'top' | 'bottom' }) {
  const gradientId = `lyricsFade-${edge}`;
  return (
    <View pointerEvents="none" style={[styles.fade, { height }, edge === 'top' ? styles.fadeTop : styles.fadeBottom]}>
      <Svg width="100%" height="100%">
        <Defs>
          <LinearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <Stop offset="0" stopColor={color} stopOpacity={edge === 'top' ? 1 : 0} />
            <Stop offset="1" stopColor={color} stopOpacity={edge === 'top' ? 0 : 1} />
          </LinearGradient>
        </Defs>
        <Rect x={0} y={0} width="100%" height="100%" fill={`url(#${gradientId})`} />
      </Svg>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: CARD_COLOR, borderRadius: RADIUS.lg, padding: SPACING.lg, gap: SPACING.md, overflow: 'hidden' },
  pressed: { opacity: 0.85 },
  cardHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardLabel: { fontSize: FONT_SIZE.body, fontWeight: '800' },
  expandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingLeft: SPACING.md,
    paddingRight: SPACING.sm,
    paddingVertical: SPACING.xs,
    borderRadius: RADIUS.pill,
    backgroundColor: 'rgba(0,0,0,0.22)',
  },
  expandText: { fontSize: FONT_SIZE.caption, fontWeight: '700' },
  compactLyrics: { fontSize: 20, lineHeight: 30, fontWeight: '700' },
  fade: { position: 'absolute', left: 0, right: 0 },
  fadeTop: { top: 0 },
  fadeBottom: { bottom: 0 },
  full: { flex: 1, backgroundColor: CARD_COLOR },
  fullHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, paddingHorizontal: SPACING.lg, paddingVertical: SPACING.md },
  fullHeaderText: { flex: 1, gap: 2 },
  fullTitle: { fontSize: FONT_SIZE.body, fontWeight: '800' },
  fullArtist: { fontSize: FONT_SIZE.caption + 1, opacity: 0.75 },
  closeButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  fullBody: { flex: 1 },
  fullContent: { paddingHorizontal: SPACING.lg, paddingTop: FULL_FADE_HEIGHT * 0.6 },
  fullLine: { fontSize: 28, lineHeight: 40, fontWeight: '800', letterSpacing: -0.3 },
  stanzaGap: { height: 24 },
  syncedLines: { gap: 4, overflow: 'hidden' },
  compactSyncedLine: { fontSize: 20, lineHeight: 28, fontWeight: '700' },
  syncedLineRow: { paddingVertical: 4 },
  lineActive: { opacity: 1 },
  lineInactive: { opacity: 0.45 },
  linePast: { opacity: 0.3 },
});
