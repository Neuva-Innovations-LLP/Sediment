/**
 * ui/components/lyrics-card.tsx
 *
 * Lyrics in Now Playing, two ways:
 * - Compact: a card tinted with the accent showing the first few lines,
 *   fading out at the bottom. Tap it (or "Expand") for the full view.
 * - Full: a full-screen view in the same tint with large lines. The lines
 *   fade in one after another as it opens, and the top and bottom edges fade
 *   into the background so lines drift in and out as you scroll.
 * Lyrics aren't timed, so nothing follows the playback position.
 */

import { useEffect, useState } from 'react';
import { Animated, Easing, Modal, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';

import { getReadableTextColor, mixHexColors } from '@/core/colors';
import { Icon } from '@/ui/icons';
import { useReducedMotion } from '@/ui/motion';
import { COLORS, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

interface LyricsCardProps {
  lyrics: string;
  title: string;
  artist: string | null;
}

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
export function LyricsCard({ lyrics, title, artist }: LyricsCardProps) {
  const [isFullOpen, setIsFullOpen] = useState(false);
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
});
