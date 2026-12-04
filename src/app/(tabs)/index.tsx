/**
 * app/(tabs)/index.tsx
 *
 * Home tab: capture and the Sink.
 * - Record and Write as the two biggest targets on the screen.
 * - The sink card: how many ideas rest at each depth (no lists of old stuff) and Dive.
 * - The Workbench, with how full it is.
 * - Only Surface ideas (last 3 days) are listed, so recent captures are easy to find.
 * - A one-line status: how many ideas there are and when the next Tide is.
 * Expired released ideas are purged here each time the screen opens.
 */

import { router } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { useCallback } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { WORKBENCH_CAPACITY } from '@/core/constants';
import { formatClockTime } from '@/core/labels';
import { getAllFragmentsAsync } from '@/data/fragment-repository';
import { getSettingsAsync } from '@/data/settings-repository';
import { countFragmentsByLayer, getVisibleSurfaceFragments } from '@/engines/sink-engine';
import { useFocusData } from '@/hooks/use-focus-data';
import { purgeExpiredReleasedAsync } from '@/services/fragment-service';
import { AppButton } from '@/ui/components/app-button';
import { FragmentRow } from '@/ui/components/fragment-row';
import { SinkColumn } from '@/ui/components/sink-column';
import { Icon } from '@/ui/icons';
import { COLORS, FONT_FAMILY, FONT_SIZE, RADIUS, SPACING, TYPE } from '@/ui/theme';

export default function SinkScreen() {
  const database = useSQLiteContext();

  const loadSinkAsync = useCallback(async () => {
    await purgeExpiredReleasedAsync(database);
    const [fragments, settings] = await Promise.all([getAllFragmentsAsync(database), getSettingsAsync(database)]);
    const nowMs = Date.now();
    return {
      nowMs,
      statusLine: createStatusLine(
        fragments.filter((fragment) => fragment.state !== 'released').length,
        settings.isTideEnabled ? formatClockTime(settings.tideHour, settings.tideMinute) : null
      ),
      layerCounts: countFragmentsByLayer(fragments, nowMs),
      surfaceFragments: getVisibleSurfaceFragments(fragments, nowMs),
      workbenchCount: fragments.filter((fragment) => fragment.state === 'workbench').length,
      sinkingCount: fragments.filter((fragment) => fragment.state === 'sinking').length,
    };
  }, [database]);

  const { data: sinkData } = useFocusData(loadSinkAsync);

  return (
    <SafeAreaView style={styles.safeArea} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={TYPE.screenTitle}>Sediment</Text>
          <Text style={styles.statusLine}>{sinkData?.statusLine ?? ' '}</Text>
        </View>

        {/* Capture first: an idea is lost if it takes more than a tap to start. */}
        <View style={styles.captureRow}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Record"
            accessibilityHint="Starts recording straight away"
            onPress={() => router.push({ pathname: '/capture', params: { mode: 'audio' } })}
            style={({ pressed }) => [styles.captureTile, styles.recordTile, pressed && styles.pressed]}
          >
            <View style={styles.recordRing}>
              <View style={styles.recordDot} />
            </View>
            <Text style={styles.captureTitle}>Record</Text>
            <Text style={styles.captureHint}>Hum it before it’s gone</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Write"
            accessibilityHint="Write down a lyric or a note"
            onPress={() => router.push({ pathname: '/capture', params: { mode: 'text' } })}
            style={({ pressed }) => [styles.captureTile, pressed && styles.pressed]}
          >
            <View style={styles.writeMark}>
              <View style={[styles.writeLine, { width: 26 }]} />
              <View style={[styles.writeLine, { width: 18 }]} />
              <View style={[styles.writeLine, { width: 22 }]} />
            </View>
            <Text style={styles.captureTitle}>Write</Text>
            <Text style={styles.captureHint}>A line, a title, chords</Text>
          </Pressable>
        </View>

        <View style={styles.card}>
          <View style={styles.cardHeader}>
            <Text style={TYPE.sectionTitle}>The sink</Text>
            <Text style={styles.cardMeta}>{sinkData ? `${sinkData.sinkingCount} resting` : ' '}</Text>
          </View>
          {sinkData && <SinkColumn layerCounts={sinkData.layerCounts} />}
          <AppButton
            label="Dive for three old ideas"
            variant="primary"
            onPress={() => router.push({ pathname: '/resurface', params: { mode: 'dive' } })}
            accessibilityHint="Brings up three old ideas"
            isDisabled={!sinkData || sinkData.sinkingCount === 0}
          />
        </View>

        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/workbench')}
          style={({ pressed }) => [styles.workbenchRow, pressed && styles.pressed]}
        >
          <View style={styles.workbenchText}>
            <Text style={styles.workbenchTitle}>Workbench</Text>
            <Text style={styles.cardMeta}>Ideas you’re turning into songs</Text>
          </View>
          <Text style={styles.workbenchCount}>
            {sinkData?.workbenchCount ?? 0}/{WORKBENCH_CAPACITY}
          </Text>
          <Icon name="chevron-right" size={20} color={COLORS.textMuted} />
        </Pressable>

        <Text style={[TYPE.sectionTitle, styles.sectionTitle]}>Last three days</Text>
        {sinkData && sinkData.surfaceFragments.length === 0 && (
          <Text style={styles.emptyText}>Nothing new yet. Record a hum or write a line.</Text>
        )}
        <View>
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
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.md },
  header: { paddingTop: SPACING.md, gap: 2 },
  statusLine: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  captureRow: { flexDirection: 'row', gap: SPACING.md, marginTop: SPACING.sm },
  captureTile: {
    flex: 1,
    padding: SPACING.md,
    paddingTop: SPACING.lg,
    gap: 4,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.surface,
    minHeight: 150,
    justifyContent: 'flex-end',
  },
  recordTile: { backgroundColor: COLORS.surfaceRaised },
  recordRing: {
    position: 'absolute',
    top: SPACING.md,
    left: SPACING.md,
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 2,
    borderColor: COLORS.recording,
    alignItems: 'center',
    justifyContent: 'center',
  },
  recordDot: { width: 22, height: 22, borderRadius: 11, backgroundColor: COLORS.recording },
  writeMark: { position: 'absolute', top: SPACING.md + 6, left: SPACING.md, gap: 6 },
  writeLine: { height: 3, borderRadius: 2, backgroundColor: COLORS.textSecondary },
  captureTitle: { color: COLORS.textPrimary, fontSize: FONT_SIZE.title, fontWeight: '800', letterSpacing: -0.4 },
  captureHint: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption + 1 },
  card: { backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, padding: SPACING.md, gap: SPACING.md },
  cardHeader: { flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between' },
  cardMeta: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption + 1 },
  workbenchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.md,
    padding: SPACING.md,
    borderRadius: RADIUS.lg,
    backgroundColor: COLORS.surface,
  },
  workbenchText: { flex: 1, gap: 2 },
  workbenchTitle: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontWeight: '700' },
  workbenchCount: { color: COLORS.accent, fontSize: FONT_SIZE.bodyLarge, fontFamily: FONT_FAMILY.mono, fontWeight: '700' },
  sectionTitle: { marginTop: SPACING.md },
  emptyText: { color: COLORS.textMuted, fontSize: FONT_SIZE.body, lineHeight: 22 },
  pressed: { opacity: 0.75 },
});

/** "14 ideas · Tide at 7:00 pm", or just the count when the Tide is off. */
function createStatusLine(ideaCount: number, tideTimeLabel: string | null): string {
  const countLabel = ideaCount === 1 ? '1 idea' : `${ideaCount} ideas`;
  return tideTimeLabel ? `${countLabel} · Tide at ${tideTimeLabel}` : countLabel;
}
