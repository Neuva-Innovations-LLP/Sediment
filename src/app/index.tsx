/**
 * app/index.tsx
 *
 * Home screen: "the Sink".
 * - Water column showing how many ideas rest at each depth (no lists of old stuff).
 * - Only Surface ideas (last 3 days) are listed, so recent captures are easy to find.
 * - Big capture buttons, Dive, Workbench and Settings.
 * Expired released ideas are purged here each time the screen opens.
 */

import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { WORKBENCH_CAPACITY } from '@/core/constants';
import { getAllFragmentsAsync } from '@/data/fragment-repository';
import { countFragmentsByLayer, getVisibleSurfaceFragments } from '@/engines/sink-engine';
import { useFocusData } from '@/hooks/use-focus-data';
import { purgeExpiredReleasedAsync } from '@/services/fragment-service';
import { AppButton } from '@/ui/components/app-button';
import { FragmentRow } from '@/ui/components/fragment-row';
import { SinkColumn } from '@/ui/components/sink-column';
import { COLORS, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

export default function SinkScreen() {
  const database = useSQLiteContext();

  const loadSinkAsync = useCallback(async () => {
    await purgeExpiredReleasedAsync(database);
    const fragments = await getAllFragmentsAsync(database);
    const nowMs = Date.now();
    return {
      nowMs,
      layerCounts: countFragmentsByLayer(fragments, nowMs),
      surfaceFragments: getVisibleSurfaceFragments(fragments, nowMs),
      workbenchCount: fragments.filter((fragment) => fragment.state === 'workbench').length,
      sinkingCount: fragments.filter((fragment) => fragment.state === 'sinking').length,
    };
  }, [database]);

  const { data: sinkData } = useFocusData(loadSinkAsync);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.appName}>Sediment</Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Settings" onPress={() => router.push('/settings')}>
            <Text style={styles.settingsIcon}>⚙</Text>
          </Pressable>
        </View>
        <Text style={styles.tagline}>Let ideas settle. They’ll come back when you’re ready.</Text>

        {sinkData && <SinkColumn layerCounts={sinkData.layerCounts} />}

        <View style={styles.actionRow}>
          <AppButton
            label="Dive"
            onPress={() => router.push({ pathname: '/resurface', params: { mode: 'dive' } })}
            style={styles.flexButton}
            accessibilityHint="Bring up a few forgotten ideas"
            isDisabled={!sinkData || sinkData.sinkingCount === 0}
          />
          <AppButton
            label={`Workbench ${sinkData?.workbenchCount ?? 0}/${WORKBENCH_CAPACITY}`}
            onPress={() => router.push('/workbench')}
            style={styles.flexButton}
          />
        </View>

        <Text style={styles.sectionTitle}>On the surface</Text>
        {sinkData && sinkData.surfaceFragments.length === 0 && (
          <Text style={styles.emptyText}>Nothing here yet. Hum something, or write a line.</Text>
        )}
        <View style={styles.list}>
          {sinkData?.surfaceFragments.map((fragment) => (
            <FragmentRow
              key={fragment.id}
              fragment={fragment}
              nowMs={sinkData.nowMs}
              onPress={() => router.push({ pathname: '/fragment/[fragmentId]', params: { fragmentId: fragment.id } })}
            />
          ))}
        </View>
      </ScrollView>

      {/* Capture is always one tap away, at the bottom where thumbs are. */}
      <View style={styles.captureBar}>
        <AppButton
          label="✎  Line"
          onPress={() => router.push({ pathname: '/capture', params: { mode: 'text' } })}
          style={styles.lineButton}
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Record a hum"
          onPress={() => router.push({ pathname: '/capture', params: { mode: 'audio' } })}
          style={({ pressed }) => [styles.recordButton, pressed && styles.pressed]}
        >
          <View style={styles.recordDot} />
        </Pressable>
        <View style={styles.lineButton} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, paddingBottom: 140, gap: SPACING.md },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  appName: { color: COLORS.textPrimary, fontSize: FONT_SIZE.display, fontWeight: '700', letterSpacing: 0.5 },
  settingsIcon: { color: COLORS.textSecondary, fontSize: 26, padding: SPACING.sm },
  tagline: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, marginBottom: SPACING.sm },
  actionRow: { flexDirection: 'row', gap: SPACING.sm },
  flexButton: { flex: 1 },
  sectionTitle: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption, letterSpacing: 1.2, textTransform: 'uppercase', marginTop: SPACING.md },
  emptyText: { color: COLORS.textMuted, fontSize: FONT_SIZE.body },
  list: { gap: SPACING.sm },
  captureBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: SPACING.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
  },
  lineButton: { width: 110 },
  recordButton: {
    width: 84,
    height: 84,
    borderRadius: RADIUS.pill,
    backgroundColor: COLORS.surfaceRaised,
    borderWidth: 3,
    borderColor: COLORS.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordDot: { width: 34, height: 34, borderRadius: RADIUS.pill, backgroundColor: COLORS.recording },
  pressed: { opacity: 0.8 },
});
