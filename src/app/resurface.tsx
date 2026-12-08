/**
 * app/resurface.tsx
 *
 * The resurfacing ritual. Opened with ?mode=tide (from the daily notification)
 * or ?mode=dive (from the home screen).
 *
 * Shows one card at a time: where the idea came up from, when it was caught,
 * the recording and/or text, and the four decisions:
 *   Rescue · Let it sink · Combine · Release
 * Combine opens a list of ideas to join this one into (engines/combine.ts).
 * Leaving without deciding is fine: the card comes back in a week.
 */

import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Animated, StyleSheet, Text, View } from 'react-native';

import { formatCaptureMoment, formatRelativeAge, formatTimeUntil } from '@/core/labels';
import { formatMusicalDetails } from '@/core/musical-details';
import type { Fragment, ResurfaceDecision, ResurfaceMode } from '@/core/types';
import { getSourceName } from '@/engines/combine';
import { getSinkLayer } from '@/engines/sink-engine';
import { combineIdeasAsync, getCombineTargetsAsync } from '@/services/combine-service';
import {
  decideOnCardAsync,
  startResurfaceSessionAsync,
  touchFragmentAsync,
  type ResurfacedCard,
} from '@/services/fragment-service';
import { useNowMs } from '@/hooks/use-now';
import { AppButton } from '@/ui/components/app-button';
import { AudioPlayerBar } from '@/ui/components/audio-player-bar';
import { CombineSheet } from '@/ui/components/combine-sheet';
import { LockableScrollView } from '@/ui/components/lockable-scroll-view';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SINK_LAYER_NAMES, SPACING } from '@/ui/theme';

/**
 * The banner shown after a decision. It must be obvious: with several cards in
 * a Dive, the next card looks similar to the last, so a quiet caption reads as
 * "nothing happened" (reported in device testing, see DEVLOG entry 008).
 */
function describeDecision(decision: ResurfaceDecision, updatedFragment: Fragment, nowMs: number): string {
  switch (decision) {
    case 'rescue':
      return 'Moved to the Workbench';
    case 'combine':
      return 'Combined';
    case 'let_sink':
      return `Sinking again. Back ${formatTimeUntil(updatedFragment.nextSurfaceAt, nowMs)}`;
    case 'release':
      return 'Released. Restore it from Settings within 30 days';
  }
}

export default function ResurfaceScreen() {
  const database = useSQLiteContext();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const resurfaceMode: ResurfaceMode = mode === 'tide' ? 'tide' : 'dive';

  const [cards, setCards] = useState<ResurfacedCard[] | null>(null);
  const [cardIndex, setCardIndex] = useState(0);
  const [lastConfirmation, setLastConfirmation] = useState<string | null>(null);
  const [isDeciding, setIsDeciding] = useState(false);
  const [hasSessionFailed, setHasSessionFailed] = useState(false);
  const [combineTargets, setCombineTargets] = useState<Fragment[] | null>(null);
  const nowMs = useNowMs();
  // Guard so a session starts exactly once, even if effects run twice in development.
  const hasStartedRef = useRef(false);

  useEffect(() => {
    if (hasStartedRef.current) return;
    hasStartedRef.current = true;
    startResurfaceSessionAsync(database, resurfaceMode)
      .then(setCards)
      .catch((caughtError: unknown) => {
        console.warn('[resurface] could not start session:', caughtError);
        setHasSessionFailed(true);
      });
  }, [database, resurfaceMode]);

  if (hasSessionFailed) {
    return (
      <View style={[styles.screen, styles.centered]}>
        <Text style={styles.emptyTitle}>Couldn’t load ideas</Text>
        <Text style={styles.emptyBody}>Go back and try again. Your ideas are safe.</Text>
        <AppButton label="Back" onPress={() => router.back()} />
      </View>
    );
  }

  if (cards === null) {
    return (
      <View style={[styles.screen, styles.centered]}>
        <ActivityIndicator color={COLORS.accent} />
      </View>
    );
  }

  if (cards.length === 0) {
    return (
      <View style={[styles.screen, styles.centered]}>
        <Text style={styles.emptyTitle}>Nothing to bring up yet</Text>
        <Text style={styles.emptyBody}>An idea has to spend at least three days in the sink before it can come back.</Text>
        <AppButton label="Back" onPress={() => router.back()} />
      </View>
    );
  }

  if (cardIndex >= cards.length) {
    return (
      <View style={[styles.screen, styles.centered]}>
        {lastConfirmation && <DecisionBanner text={lastConfirmation} />}
        <Text style={styles.emptyTitle}>That’s all for now</Text>
        <AppButton label="Done" variant="primary" onPress={() => router.back()} />
      </View>
    );
  }

  const currentCard = cards[cardIndex];
  const { fragment } = currentCard;
  const sinkLayer = getSinkLayer(fragment.createdAt, nowMs);

  const decideAsync = async (decision: ResurfaceDecision) => {
    if (isDeciding) return;
    setIsDeciding(true);
    try {
      const decisionResult = await decideOnCardAsync(database, currentCard, decision);
      if (!decisionResult.isSaved) {
        Alert.alert('Workbench is full', 'It holds five ideas. Sink or release one there first, or let this one sink for now.');
        return;
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setLastConfirmation(describeDecision(decision, decisionResult.fragment, Date.now()));
      setCardIndex((previousIndex) => previousIndex + 1);
    } catch (caughtError) {
      // Never fail silently: tell the user and log the real reason for bug reports.
      console.warn(`[resurface] decision "${decision}" failed:`, caughtError);
      Alert.alert('Didn’t save', 'Your idea is unchanged. Try again.');
    } finally {
      setIsDeciding(false);
    }
  };

  /** Combine: pick a target first; the decision is saved only once one is chosen. */
  const openCombineAsync = async () => {
    const targets = await getCombineTargetsAsync(database, fragment);
    if (targets.length === 0) {
      Alert.alert('Nothing to combine with yet', 'Rescue an idea to the Workbench, or give an idea a title, then combine old ideas into it.');
      return;
    }
    setCombineTargets(targets);
  };

  const combineIntoAsync = async (target: Fragment) => {
    if (isDeciding) return;
    setIsDeciding(true);
    try {
      const combineResult = await combineIdeasAsync(database, fragment, target, currentCard.impressionId);
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setCombineTargets(null);
      setLastConfirmation(
        `Combined into “${target.title ?? 'Untitled'}”` + (combineResult.missingFileCount > 0 ? ` (${combineResult.missingFileCount} missing file skipped)` : '')
      );
      setCardIndex((previousIndex) => previousIndex + 1);
    } catch (caughtError) {
      console.warn('[resurface] combine failed:', caughtError);
      Alert.alert('Didn’t combine', 'Both ideas are unchanged. Try again.');
    } finally {
      setIsDeciding(false);
    }
  };

  return (
    <LockableScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {/* key = card index, so the banner animates in again after every decision. */}
      {lastConfirmation && <DecisionBanner key={`banner-${cardIndex}`} text={lastConfirmation} />}
      {cards.length > 1 && (
        <Text style={styles.progress}>
          {cardIndex + 1} / {cards.length}
        </Text>
      )}

      {/* key = fragment id, so each new card slides in visibly. */}
      <CardEntrance key={fragment.id}>
        <View style={styles.card}>
          <Text style={styles.origin}>From the {SINK_LAYER_NAMES[sinkLayer].toLowerCase()}</Text>
          <Text style={styles.age}>{formatRelativeAge(fragment.createdAt, nowMs)}</Text>
          <Text style={styles.moment}>{formatCaptureMoment(fragment.createdAt)}</Text>
          {formatMusicalDetails(fragment.musicalKey, fragment.tempoBpm) !== '' && (
            <Text style={styles.musicalDetails}>{formatMusicalDetails(fragment.musicalKey, fragment.tempoBpm)}</Text>
          )}

          {fragment.title && <Text style={styles.title}>{fragment.title}</Text>}
          {fragment.audioPath && (
            // key forces a fresh player for each card.
            <AudioPlayerBar
              key={fragment.id}
              audioPath={fragment.audioPath}
              knownDurationMs={fragment.durationMs}
              onFirstPlay={() => void touchFragmentAsync(database, fragment.id)}
              lockScreenTitle={fragment.title ?? 'Idea'}
            />
          )}
          {fragment.body && <Text style={styles.body}>{fragment.body}</Text>}
        </View>
      </CardEntrance>

      <View style={styles.decisionGrid}>
        <AppButton label="Rescue" tintColor={COLORS.rescue} onPress={() => decideAsync('rescue')} style={styles.decisionButton} isDisabled={isDeciding} accessibilityHint="Moves it to the Workbench" />
        <AppButton label="Let it sink" onPress={() => decideAsync('let_sink')} style={styles.decisionButton} isDisabled={isDeciding} accessibilityHint="It comes back later, after a longer wait" />
        <AppButton label="Combine" onPress={() => void openCombineAsync()} style={styles.decisionButton} isDisabled={isDeciding} accessibilityHint="Joins it into another idea" />
        <AppButton label="Release" tintColor={COLORS.release} onPress={() => decideAsync('release')} style={styles.decisionButton} isDisabled={isDeciding} accessibilityHint="Deletes it after 30 days" />
      </View>
      <Text style={styles.footnote}>Skip it and it comes back in a week.</Text>
      <CombineSheet
        targets={combineTargets}
        sourceName={getSourceName(fragment)}
        isBusy={isDeciding}
        onPick={(target) => void combineIntoAsync(target)}
        onClose={() => setCombineTargets(null)}
      />
    </LockableScrollView>
  );
}

/** A clearly visible confirmation pill that fades in. */
function DecisionBanner({ text }: { text: string }) {
  const [fadeProgress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(fadeProgress, { toValue: 1, duration: 250, useNativeDriver: true }).start();
  }, [fadeProgress]);
  return (
    <Animated.View style={[styles.banner, { opacity: fadeProgress }]} accessibilityLiveRegion="polite">
      <Text style={styles.bannerText}>{text}</Text>
    </Animated.View>
  );
}

/** Slides and fades a card in, so moving to the next card is unmistakable. */
function CardEntrance({ children }: { children: ReactNode }) {
  const [entranceProgress] = useState(() => new Animated.Value(0));
  useEffect(() => {
    Animated.timing(entranceProgress, { toValue: 1, duration: 300, useNativeDriver: true }).start();
  }, [entranceProgress]);
  return (
    <Animated.View
      style={{
        opacity: entranceProgress,
        transform: [{ translateY: entranceProgress.interpolate({ inputRange: [0, 1], outputRange: [24, 0] }) }],
      }}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  centered: { alignItems: 'center', justifyContent: 'center', padding: SPACING.lg, gap: SPACING.md },
  content: { padding: SPACING.lg, gap: SPACING.md },
  banner: {
    alignSelf: 'center',
    paddingVertical: SPACING.sm,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceRaised,
    borderLeftWidth: 3,
    borderLeftColor: COLORS.accent,
  },
  bannerText: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontWeight: '600', textAlign: 'center' },
  progress: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono, textAlign: 'right' },
  card: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    borderWidth: HAIRLINE_WIDTH,
    borderColor: COLORS.border,
    padding: SPACING.lg,
    gap: SPACING.sm,
  },
  origin: { color: COLORS.accent, fontSize: FONT_SIZE.body },
  musicalDetails: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, fontFamily: FONT_FAMILY.mono },
  age: { color: COLORS.textPrimary, fontSize: FONT_SIZE.display, fontWeight: '300' },
  moment: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body },
  title: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontWeight: '600' },
  body: { color: COLORS.textPrimary, fontSize: FONT_SIZE.title, lineHeight: 32, marginTop: SPACING.sm },
  decisionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  decisionButton: { flexBasis: '48%', flexGrow: 1 },
  footnote: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, textAlign: 'center' },
  emptyTitle: { color: COLORS.textPrimary, fontSize: FONT_SIZE.title, fontWeight: '600' },
  emptyBody: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, textAlign: 'center' },
});
