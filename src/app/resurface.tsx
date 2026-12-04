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
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Alert, ScrollView, StyleSheet, Text, View } from 'react-native';

import { formatCaptureMoment, formatRelativeAge } from '@/core/labels';
import type { ResurfaceDecision, ResurfaceMode } from '@/core/types';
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

/** What the user sees after each decision, briefly, before the next card. */
const DECISION_CONFIRMATIONS: Record<ResurfaceDecision, string> = {
  rescue: 'Rescued to the Workbench',
  combine: 'Kept for combining',
  let_sink: 'Sinking again, for longer',
  release: 'Released. Restorable for 30 days',
};

export default function ResurfaceScreen() {
  const database = useSQLiteContext();
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const resurfaceMode: ResurfaceMode = mode === 'tide' ? 'tide' : 'dive';

  const [cards, setCards] = useState<ResurfacedCard[] | null>(null);
  const [cardIndex, setCardIndex] = useState(0);
  const [lastConfirmation, setLastConfirmation] = useState<string | null>(null);
  const [isDeciding, setIsDeciding] = useState(false);
  const nowMs = useNowMs();
  // Guard so a session starts exactly once, even if effects run twice in development.
  const hasStartedRef = useRef(false);

  useEffect(() => {
    if (hasStartedRef.current) return;
    hasStartedRef.current = true;
    void startResurfaceSessionAsync(database, resurfaceMode).then(setCards);
  }, [database, resurfaceMode]);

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
        {lastConfirmation && <Text style={styles.confirmation}>{lastConfirmation}</Text>}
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
      void Haptics.selectionAsync();
      setLastConfirmation(DECISION_CONFIRMATIONS[decision]);
      setCardIndex((previousIndex) => previousIndex + 1);
    } finally {
      setIsDeciding(false);
    }
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      {lastConfirmation && <Text style={styles.confirmation}>{lastConfirmation}</Text>}
      {cards.length > 1 && (
        <Text style={styles.progress}>
          {cardIndex + 1} of {cards.length}
        </Text>
      )}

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
            onFirstPlay={() => void touchFragmentAsync(database, fragment.id)}
          />
        )}
        {fragment.body && <Text style={styles.body}>{fragment.body}</Text>}
      </View>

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

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  centered: { alignItems: 'center', justifyContent: 'center', padding: SPACING.lg, gap: SPACING.md },
  content: { padding: SPACING.lg, gap: SPACING.md },
  confirmation: { color: COLORS.rescue, fontSize: FONT_SIZE.caption, textAlign: 'center' },
  progress: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, textAlign: 'center' },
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
