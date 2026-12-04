/**
 * app/resurface.tsx
 *
 * The resurfacing ritual. Opened with ?mode=tide (from the daily notification)
 * or ?mode=dive (from the home screen).
 *
 * Shows one card at a time: where the idea came up from, when it was caught,
 * the recording and/or text, and the four decisions:
 *   Rescue · Let it sink · Combine · Release
 * Leaving without deciding is fine: the card comes back in a week.
 */

import * as Haptics from 'expo-haptics';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ActivityIndicator, Alert, Animated, ScrollView, StyleSheet, Text, View } from 'react-native';

import { formatCaptureMoment, formatRelativeAge, formatTimeUntil } from '@/core/labels';
import type { Fragment, ResurfaceDecision, ResurfaceMode } from '@/core/types';
import { getSinkLayer } from '@/engines/sink-engine';
import {
  decideOnCardAsync,
  startResurfaceSessionAsync,
  touchFragmentAsync,
  type ResurfacedCard,
} from '@/services/fragment-service';
import { useNowMs } from '@/hooks/use-now';
import { AppButton } from '@/ui/components/app-button';
import { AudioPlayerBar } from '@/ui/components/audio-player-bar';
import { COLORS, FONT_SIZE, RADIUS, SINK_LAYER_NAMES, SPACING } from '@/ui/theme';

/**
 * The banner shown after a decision. It must be obvious: with several cards in
 * a Dive, the next card looks similar to the last, so a quiet caption reads as
 * "nothing happened" (reported in device testing, see DEVLOG entry 008).
 */
function describeDecision(decision: ResurfaceDecision, updatedFragment: Fragment, nowMs: number): string {
  switch (decision) {
    case 'rescue':
      return '🛟 Rescued to your Workbench';
    case 'combine':
      return '🔗 Kept on your Workbench to combine';
    case 'let_sink':
      return `🌊 Sinking again. Back ${formatTimeUntil(updatedFragment.nextSurfaceAt, nowMs)}`;
    case 'release':
      return '🍂 Released. Restorable for 30 days in Settings';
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
        <Text style={styles.emptyTitle}>Couldn’t bring ideas up</Text>
        <Text style={styles.emptyBody}>Something went wrong reading your Sink. Please go back and try again.</Text>
        <AppButton label="Back to the Sink" onPress={() => router.back()} />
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
        <Text style={styles.emptyTitle}>The water is still</Text>
        <Text style={styles.emptyBody}>
          Nothing has sunk deep enough to come back yet. Ideas need about three days in the Sink before they can resurface.
        </Text>
        <AppButton label="Back to the Sink" onPress={() => router.back()} />
      </View>
    );
  }

  if (cardIndex >= cards.length) {
    return (
      <View style={[styles.screen, styles.centered]}>
        {lastConfirmation && <DecisionBanner text={lastConfirmation} />}
        <Text style={styles.emptyTitle}>Back to the depths</Text>
        <Text style={styles.emptyBody}>That’s all for now. More ideas will drift up over time.</Text>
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
        Alert.alert('Workbench is full', 'Finish, sink or release something on your Workbench first, or let this one sink for now.');
        return;
      }
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      setLastConfirmation(describeDecision(decision, decisionResult.fragment, Date.now()));
      setCardIndex((previousIndex) => previousIndex + 1);
    } catch (caughtError) {
      // Never fail silently: tell the user and log the real reason for bug reports.
      console.warn(`[resurface] decision "${decision}" failed:`, caughtError);
      Alert.alert('That didn’t save', 'Something went wrong. Your idea is unchanged. Please try again.');
    } finally {
      setIsDeciding(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {/* key = card index, so the banner animates in again after every decision. */}
      {lastConfirmation && <DecisionBanner key={`banner-${cardIndex}`} text={lastConfirmation} />}
      {cards.length > 1 && (
        <Text style={styles.progress}>
          Idea {cardIndex + 1} of {cards.length}
        </Text>
      )}

      {/* key = fragment id, so each new card slides in visibly. */}
      <CardEntrance key={fragment.id}>
        <View style={styles.card}>
          <Text style={styles.origin}>Back from the {SINK_LAYER_NAMES[sinkLayer]}</Text>
          <Text style={styles.age}>{formatRelativeAge(fragment.createdAt, nowMs)}</Text>
          <Text style={styles.moment}>{formatCaptureMoment(fragment.createdAt)}</Text>

          {fragment.title && <Text style={styles.title}>{fragment.title}</Text>}
          {fragment.audioPath && (
            // key forces a fresh player for each card.
            <AudioPlayerBar
              key={fragment.id}
              audioPath={fragment.audioPath}
              knownDurationMs={fragment.durationMs}
              onFirstPlay={() => void touchFragmentAsync(database, fragment.id)}
            />
          )}
          {fragment.body && <Text style={styles.body}>{fragment.body}</Text>}
        </View>
      </CardEntrance>

      <View style={styles.decisionGrid}>
        <AppButton label="🛟 Rescue" tintColor={COLORS.rescue} onPress={() => decideAsync('rescue')} style={styles.decisionButton} isDisabled={isDeciding} />
        <AppButton label="🌊 Let it sink" onPress={() => decideAsync('let_sink')} style={styles.decisionButton} isDisabled={isDeciding} />
        <AppButton label="🔗 Combine" onPress={() => decideAsync('combine')} style={styles.decisionButton} isDisabled={isDeciding} />
        <AppButton label="🍂 Release" tintColor={COLORS.release} onPress={() => decideAsync('release')} style={styles.decisionButton} isDisabled={isDeciding} />
      </View>
      <Text style={styles.footnote}>Not sure? Just leave. It’ll come back in a week.</Text>
    </ScrollView>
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
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surfaceRaised,
    borderWidth: 1,
    borderColor: COLORS.accent,
  },
  bannerText: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontWeight: '600', textAlign: 'center' },
  progress: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, fontWeight: '600', textAlign: 'center' },
  card: { backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, padding: SPACING.lg, gap: SPACING.sm },
  origin: { color: COLORS.accent, fontSize: FONT_SIZE.caption, letterSpacing: 1.2, textTransform: 'uppercase' },
  age: { color: COLORS.textPrimary, fontSize: FONT_SIZE.display, fontWeight: '300' },
  moment: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, marginBottom: SPACING.sm },
  title: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontWeight: '600' },
  body: { color: COLORS.textPrimary, fontSize: FONT_SIZE.title, lineHeight: 32, marginTop: SPACING.sm },
  decisionGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  decisionButton: { flexBasis: '48%', flexGrow: 1 },
  footnote: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, textAlign: 'center' },
  emptyTitle: { color: COLORS.textPrimary, fontSize: FONT_SIZE.title, fontWeight: '600' },
  emptyBody: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, textAlign: 'center' },
});
