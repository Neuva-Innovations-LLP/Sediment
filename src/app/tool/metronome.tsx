/**
 * app/tool/metronome.tsx
 *
 * Metronome: tempo with −/+ and tap tempo (the same tap pad as a song's
 * tempo sheet), beats per bar, accented "one".
 * Generated as a sample-accurate looping bar, so it keeps time, and plays
 * alongside the music player. Below it, delay times: what each note length
 * lasts at this tempo (straight, dotted, triplet), for setting a delay or
 * reverb to the beat.
 */

import { useState } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { getNoteDurations, getTempoMarking } from '@/core/click-track';
import { clampTempoBpm } from '@/core/musical-details';
import { useLoopingSound } from '@/hooks/use-looping-sound';
import { getClickTrackUri } from '@/services/generated-sounds';
import { AppButton } from '@/ui/components/app-button';
import { Card, CardHeader } from '@/ui/components/card';
import { ChoiceChips } from '@/ui/components/choice-chips';
import { StepButton } from '@/ui/components/stepper';
import { TapTempoPad } from '@/ui/components/tap-tempo-pad';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, SPACING } from '@/ui/theme';

/** Beats-per-bar choices. 1 gives an even click with no accent. */
const BEAT_CHOICES = [1, 2, 3, 4, 5, 6, 7].map((beats) => ({ value: beats, label: String(beats), accessibilityLabel: `${beats} beats per bar` }));

/** Tempo steps on the −/+ buttons. */
const BPM_STEPS = [-5, -1, 1, 5] as const;

export default function MetronomeScreen() {
  const metronome = useLoopingSound();
  const [bpm, setBpm] = useState(100);
  const [beatsPerBar, setBeatsPerBar] = useState(4);
  const isRunning = metronome.playingKey !== null;

  /** Applies a new tempo or metre, restarting the loop if it's running. */
  const update = (nextBpm: number, nextBeats: number) => {
    const safeBpm = clampTempoBpm(nextBpm);
    setBpm(safeBpm);
    setBeatsPerBar(nextBeats);
    if (isRunning) metronome.playLoop(`${safeBpm}-${nextBeats}`, getClickTrackUri(safeBpm, nextBeats));
  };

  const toggle = () => {
    if (isRunning) metronome.stop();
    else metronome.playLoop(`${bpm}-${beatsPerBar}`, getClickTrackUri(bpm, beatsPerBar));
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Card>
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
            <StepButton
              key={step}
              label={step > 0 ? `+${step}` : `−${Math.abs(step)}`}
              accessibilityLabel={`${step > 0 ? 'Faster' : 'Slower'} by ${Math.abs(step)}`}
              onPress={() => update(bpm + step, beatsPerBar)}
              style={styles.flexButton}
            />
          ))}
        </View>

        <TapTempoPad onTempo={(tappedBpm) => update(tappedBpm, beatsPerBar)} />

        <Text style={styles.fieldLabel}>Beats per bar</Text>
        <ChoiceChips choices={BEAT_CHOICES} value={beatsPerBar} onChange={(beats) => update(bpm, beats)} isMono />

        <AppButton label={isRunning ? 'Stop' : 'Start'} variant="primary" onPress={toggle} />
      </Card>

      <Card>
        <CardHeader title={`Delay times at ${bpm} BPM`} meta="ms" />
        <View style={styles.tableRow}>
          <Text style={[styles.tableCell, styles.tableHead, styles.noteColumn]}>Note</Text>
          <Text style={[styles.tableCell, styles.tableHead]}>Straight</Text>
          <Text style={[styles.tableCell, styles.tableHead]}>Dotted</Text>
          <Text style={[styles.tableCell, styles.tableHead]}>Triplet</Text>
        </View>
        {getNoteDurations(bpm).map((duration) => (
          <View key={duration.name} style={styles.tableRow}>
            <Text style={[styles.tableCell, styles.noteColumn]}>{duration.name}</Text>
            <Text style={styles.tableCell}>{duration.straightMs}</Text>
            <Text style={styles.tableCell}>{duration.dottedMs}</Text>
            <Text style={styles.tableCell}>{duration.tripletMs}</Text>
          </View>
        ))}
        <Text style={styles.hint}>Set a delay to the 1/8 or dotted 1/8 for an echo that sits in the groove.</Text>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl },
  tempoRow: { flexDirection: 'row', alignItems: 'flex-end', gap: SPACING.md },
  bpm: { color: COLORS.textPrimary, fontSize: 76, fontWeight: '800', fontFamily: FONT_FAMILY.mono, letterSpacing: -3, lineHeight: 80 },
  bpmUnit: { color: COLORS.accent, fontSize: FONT_SIZE.caption, fontWeight: '800', letterSpacing: 1.2 },
  marking: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, fontStyle: 'italic', marginBottom: 10 },
  stepRow: { flexDirection: 'row', gap: SPACING.sm },
  flexButton: { flex: 1 },
  fieldLabel: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption + 1, marginBottom: -SPACING.sm },
  tableRow: { flexDirection: 'row', paddingVertical: 6, borderBottomWidth: HAIRLINE_WIDTH, borderBottomColor: COLORS.border },
  tableCell: { flex: 1, color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontFamily: FONT_FAMILY.mono, textAlign: 'right' },
  tableHead: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: undefined },
  noteColumn: { flex: 0.8, textAlign: 'left' },
  hint: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, lineHeight: 17 },
});
