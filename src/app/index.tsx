/**
 * app/index.tsx
 *
 * Home screen: "the Sink".
 * - Water column showing how many ideas rest at each depth (no lists of old stuff).
 * - Only Surface ideas (last 3 days) are listed, so recent captures are easy to find.
 * - A one-line status: how many ideas are down there and when the next Tide is.
 * - Record and Write at the bottom, where thumbs are; Dive, Listen, Workbench and Settings above.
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
import { LinkRow } from '@/ui/components/link-row';
import { SinkColumn } from '@/ui/components/sink-column';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SPACING } from '@/ui/theme';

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
    <SafeAreaView style={styles.safeArea} edges={['top', 'bottom']}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.appName}>Sediment</Text>
          <Pressable accessibilityRole="button" onPress={() => router.push('/settings')} hitSlop={12}>
            <Text style={styles.settingsLink}>Settings</Text>
          </Pressable>
        </View>
        <Text style={styles.statusLine}>{sinkData?.statusLine ?? ' '}</Text>

        {sinkData && <SinkColumn layerCounts={sinkData.layerCounts} />}

        <View style={styles.actionRow}>
          <AppButton
            label="Dive"
            onPress={() => router.push({ pathname: '/resurface', params: { mode: 'dive' } })}
            style={styles.flexButton}
            accessibilityHint="Brings up three old ideas"
            isDisabled={!sinkData || sinkData.sinkingCount === 0}
          />
          <AppButton
            label="Listen"
            onPress={() => router.push('/listen')}
            style={styles.flexButton}
            accessibilityHint="Plays your recordings back to back"
          />
        </View>
        <View style={styles.linkList}>
          <LinkRow
            label="Workbench"
            value={`${sinkData?.workbenchCount ?? 0} of ${WORKBENCH_CAPACITY}`}
            onPress={() => router.push('/workbench')}
          />
          <LinkRow label="Playlists" onPress={() => router.push('/playlists')} />
        </View>

        <Text style={styles.sectionTitle}>Last three days</Text>
        {sinkData && sinkData.surfaceFragments.length === 0 && (
          <Text style={styles.emptyText}>Nothing new. Tap the red button and hum, or write a line.</Text>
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
          label="Write"
          onPress={() => router.push({ pathname: '/capture', params: { mode: 'text' } })}
          style={styles.sideButton}
          accessibilityHint="Write down a lyric or a note"
        />
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Record"
          accessibilityHint="Starts recording straight away"
          onPress={() => router.push({ pathname: '/capture', params: { mode: 'audio' } })}
          style={({ pressed }) => [styles.recordButton, pressed && styles.pressed]}
        >
          <View style={styles.recordDot} />
        </Pressable>
        <View style={styles.sideButton} />
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safeArea: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, paddingBottom: 140, gap: SPACING.md },
  header: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  appName: { color: COLORS.textPrimary, fontSize: 28, fontWeight: '700' },
  settingsLink: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body },
  statusLine: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono, marginTop: -SPACING.sm },
  actionRow: { flexDirection: 'row', gap: SPACING.sm },
  flexButton: { flex: 1 },
  sectionTitle: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontWeight: '600', marginTop: SPACING.md },
  emptyText: { color: COLORS.textMuted, fontSize: FONT_SIZE.body, lineHeight: 22 },
  list: { borderTopWidth: HAIRLINE_WIDTH, borderTopColor: COLORS.border },
  linkList: { borderTopWidth: HAIRLINE_WIDTH, borderTopColor: COLORS.border },
  captureBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: SPACING.xl,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
  },
  sideButton: { width: 96 },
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

/** "14 ideas · Tide at 7:00 pm", or just the count when the Tide is off. */
function createStatusLine(ideaCount: number, tideTimeLabel: string | null): string {
  const countLabel = ideaCount === 1 ? '1 idea' : `${ideaCount} ideas`;
  return tideTimeLabel ? `${countLabel} · Tide at ${tideTimeLabel}` : countLabel;
}
