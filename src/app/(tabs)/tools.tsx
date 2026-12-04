/**
 * app/(tabs)/tools.tsx
 *
 * Small tools a musician reaches for while writing:
 * - Metronome: tempo with −/+ and tap tempo, beats per bar, accented "one".
 *   Generated as a sample-accurate looping bar, so it keeps time.
 * - Reference tone: hold a note (A = 440 Hz) to tune or find the key.
 * Both play alongside the music player. Per-song tools (speed, pitch, A–B
 * loop, a click at the song's tempo) are on each song's page.
 */

import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { clampBpm, getTapTempoBpm, getTempoMarking, NOTE_NAMES } from '@/core/click-track';
import { useLoopingSound } from '@/hooks/use-looping-sound';
import { getClickTrackUri, getReferenceToneUri } from '@/services/generated-sounds';
import { AppButton } from '@/ui/components/app-button';
import { COLORS, FONT_FAMILY, FONT_SIZE, RADIUS, SPACING, TYPE } from '@/ui/theme';

/** Beats-per-bar choices. 1 gives an even click with no accent. */
const BEAT_CHOICES = [1, 2, 3, 4, 5, 6, 7] as const;

/** Tempo steps on the −/+ buttons. */
const BPM_STEPS = [-5, -1, 1, 5] as const;

export default function ToolsScreen() {
  return (
    <SafeAreaView style={styles.screen} edges={['top']}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={[TYPE.screenTitle, styles.screenTitle]}>Tools</Text>
        <MetronomeCard />
        <ReferenceToneCard />
        <Text style={styles.footnote}>
          On each song’s page: speed, pitch, A–B loop, and a click at the song’s tempo.
        </Text>
      </ScrollView>
    </SafeAreaView>
  );
}

/** Metronome with tap tempo. */
function MetronomeCard() {
  const metronome = useLoopingSound();
  const [bpm, setBpm] = useState(100);
  const [beatsPerBar, setBeatsPerBar] = useState(4);
  const [tapTimesMs, setTapTimesMs] = useState<number[]>([]);
  const isRunning = metronome.playingKey !== null;

  /** Applies a new tempo or metre, restarting the loop if it's running. */
  const update = (nextBpm: number, nextBeats: number) => {
    const safeBpm = clampBpm(nextBpm);
    setBpm(safeBpm);
    setBeatsPerBar(nextBeats);
    if (isRunning) metronome.playLoop(`${safeBpm}-${nextBeats}`, getClickTrackUri(safeBpm, nextBeats));
  };

  const tap = () => {
    const nowMs = Date.now();
    const nextTaps = [...tapTimesMs, nowMs].slice(-8);
    setTapTimesMs(nextTaps);
    const tappedBpm = getTapTempoBpm(nextTaps);
    if (tappedBpm !== null) update(tappedBpm, beatsPerBar);
  };

  const toggle = () => {
    if (isRunning) metronome.stop();
    else metronome.playLoop(`${bpm}-${beatsPerBar}`, getClickTrackUri(bpm, beatsPerBar));
  };

  return (
    <View style={styles.card}>
      <Text style={TYPE.label}>Metronome</Text>
      <View style={styles.tempoRow}>
        <Text style={styles.bpm} accessibilityLabel={`${bpm} beats per minute`}>
          {bpm}
        </Text>
        <View>
          <Text style={styles.bpmUnit}>BPM</Text>
          <Text style={styles.marking}>{getTempoMarking(bpm)}</Text>
        </View>
      </View>

      <View style={styles.stepRow}>
        {BPM_STEPS.map((step) => (
          <Pressable
            key={step}
            accessibilityRole="button"
            accessibilityLabel={`${step > 0 ? 'Faster' : 'Slower'} by ${Math.abs(step)}`}
            onPress={() => update(bpm + step, beatsPerBar)}
            style={({ pressed }) => [styles.stepButton, pressed && styles.pressed]}
          >
            <Text style={styles.stepLabel}>{step > 0 ? `+${step}` : `−${Math.abs(step)}`}</Text>
          </Pressable>
        ))}
      </View>

      <Text style={styles.fieldLabel}>Beats per bar</Text>
      <View style={styles.chipRow}>
        {BEAT_CHOICES.map((beats) => (
          <Pressable
            key={beats}
            accessibilityRole="button"
            accessibilityState={{ selected: beats === beatsPerBar }}
            onPress={() => update(bpm, beats)}
            style={[styles.chip, beats === beatsPerBar && styles.chipActive]}
          >
            <Text style={[styles.chipLabel, beats === beatsPerBar && styles.chipLabelActive]}>{beats}</Text>
          </Pressable>
        ))}
      </View>

      <View style={styles.buttonRow}>
        <AppButton label="Tap tempo" style={styles.flexButton} onPress={tap} accessibilityHint="Tap along to set the tempo" />
        <AppButton label={isRunning ? 'Stop' : 'Start'} variant="primary" style={styles.flexButton} onPress={toggle} />
      </View>
    </View>
  );
}

/** Twelve note buttons; tap one to hold it, tap again to stop. */
function ReferenceToneCard() {
  const tone = useLoopingSound();

  const toggleNote = (noteIndex: number) => {
    const key = String(noteIndex);
    if (tone.playingKey === key) tone.stop();
    else tone.playLoop(key, getReferenceToneUri(noteIndex));
  };

  return (
    <View style={styles.card}>
      <View style={styles.cardHeader}>
        <Text style={TYPE.label}>Reference tone</Text>
        <Text style={styles.cardMeta}>A = 440 Hz</Text>
      </View>
      <View style={styles.noteGrid}>
        {NOTE_NAMES.map((noteName, noteIndex) => {
          const isPlaying = tone.playingKey === String(noteIndex);
          return (
            <Pressable
              key={noteName}
              accessibilityRole="button"
              accessibilityLabel={`${noteName} reference tone`}
              accessibilityState={{ selected: isPlaying }}
              onPress={() => toggleNote(noteIndex)}
              style={({ pressed }) => [styles.note, isPlaying && styles.noteActive, pressed && styles.pressed]}
            >
              <Text style={[styles.noteLabel, isPlaying && styles.noteLabelActive]}>{noteName}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.md },
  screenTitle: { paddingTop: SPACING.md },
  card: { backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, padding: SPACING.md, gap: SPACING.md },
  cardHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline' },
  cardMeta: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  tempoRow: { flexDirection: 'row', alignItems: 'flex-end', gap: SPACING.md },
  bpm: { color: COLORS.textPrimary, fontSize: 76, fontWeight: '800', fontFamily: FONT_FAMILY.mono, letterSpacing: -3, lineHeight: 80 },
  bpmUnit: { color: COLORS.accent, fontSize: FONT_SIZE.caption, fontWeight: '800', letterSpacing: 1.2 },
  marking: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, fontStyle: 'italic', marginBottom: 10 },
  stepRow: { flexDirection: 'row', gap: SPACING.sm },
  stepButton: { flex: 1, height: 44, borderRadius: RADIUS.md, backgroundColor: COLORS.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  stepLabel: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontWeight: '700', fontFamily: FONT_FAMILY.mono },
  fieldLabel: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption + 1 },
  chipRow: { flexDirection: 'row', gap: SPACING.xs, marginTop: -SPACING.xs },
  chip: { flex: 1, height: 38, borderRadius: RADIUS.sm, backgroundColor: COLORS.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  chipActive: { backgroundColor: COLORS.textPrimary },
  chipLabel: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, fontWeight: '700', fontFamily: FONT_FAMILY.mono },
  chipLabelActive: { color: COLORS.background },
  buttonRow: { flexDirection: 'row', gap: SPACING.sm },
  flexButton: { flex: 1 },
  noteGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  note: { width: '15.5%', aspectRatio: 1, borderRadius: RADIUS.md, backgroundColor: COLORS.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  noteActive: { backgroundColor: COLORS.accent },
  noteLabel: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontWeight: '700' },
  noteLabelActive: { color: COLORS.onAccent },
  pressed: { opacity: 0.7 },
  footnote: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption + 1, lineHeight: 18 },
});
