/**
 * app/tool/tuner.tsx
 *
 * Tuner, two ways:
 * - Listen: the microphone finds the note being played or sung and a needle
 *   shows how many cents sharp or flat it is (green within ±5 cents). The
 *   music player pauses while it listens, so it only hears you.
 * - By ear: tap a note to hold a reference tone, tap again to stop.
 * Concert pitch (A4) can be set from 430 to 450 Hz for bands that tune off
 * 440, and applies to both.
 */

import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { NOTE_NAMES } from '@/core/click-track';
import { useLoopingSound } from '@/hooks/use-looping-sound';
import { useMusicPlayer } from '@/hooks/use-music-player';
import { useTuner } from '@/hooks/use-tuner';
import { getReferenceToneUri } from '@/services/generated-sounds';
import { AppButton } from '@/ui/components/app-button';
import { Card, CardHeader } from '@/ui/components/card';
import { Stepper } from '@/ui/components/stepper';
import { COLORS, FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

/** Concert pitch range offered. */
const MIN_CONCERT_PITCH_HZ = 430;
const MAX_CONCERT_PITCH_HZ = 450;
/** Within this many cents counts as in tune. */
const IN_TUNE_CENTS = 5;

export default function TunerScreen() {
  const [concertPitchHz, setConcertPitchHz] = useState(440);
  const tuner = useTuner(concertPitchHz);
  const tone = useLoopingSound();
  const player = useMusicPlayer();

  const startListening = () => {
    player.pause();
    tone.stop();
    void tuner.start();
  };

  const changeConcertPitch = (step: number) => {
    const next = Math.min(MAX_CONCERT_PITCH_HZ, Math.max(MIN_CONCERT_PITCH_HZ, concertPitchHz + step));
    setConcertPitchHz(next);
    // A held tone follows the new tuning.
    if (tone.playingKey !== null) tone.playLoop(tone.playingKey, getReferenceToneUri(Number(tone.playingKey), next));
  };

  const toggleNote = (noteIndex: number) => {
    const key = String(noteIndex);
    if (tone.playingKey === key) {
      tone.stop();
      return;
    }
    tuner.stop();
    tone.playLoop(key, getReferenceToneUri(noteIndex, concertPitchHz));
  };

  const reading = tuner.reading;
  const isInTune = reading !== null && Math.abs(reading.cents) <= IN_TUNE_CENTS;

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Card>
        <View style={styles.readout} accessibilityLiveRegion="polite">
          <Text style={[styles.noteName, isInTune && styles.inTune]} accessibilityLabel={reading ? `${reading.noteName} ${reading.octave}` : 'No note'}>
            {reading ? reading.noteName : '–'}
            {reading && <Text style={styles.octave}>{reading.octave}</Text>}
          </Text>
          <Text style={styles.detail}>
            {reading
              ? `${reading.cents > 0 ? '+' : ''}${reading.cents} cents · ${reading.frequencyHz.toFixed(1)} Hz`
              : tuner.isListening
                ? 'Play or sing a note'
                : 'Tap Listen and play a note'}
          </Text>
        </View>

        <Needle cents={reading?.cents ?? null} isInTune={isInTune} />
        <View style={styles.scaleLabels}>
          <Text style={styles.scaleLabel}>Flat</Text>
          <Text style={styles.scaleLabel}>In tune</Text>
          <Text style={styles.scaleLabel}>Sharp</Text>
        </View>

        {tuner.error && <Text style={styles.error}>{tuner.error}</Text>}
        <AppButton
          label={tuner.isListening ? 'Stop listening' : 'Listen'}
          variant={tuner.isListening ? 'secondary' : 'primary'}
          onPress={tuner.isListening ? tuner.stop : startListening}
          accessibilityHint="Uses the microphone. Nothing is recorded."
        />
      </Card>

      <Card>
        <CardHeader title="Reference notes" meta="Tap to hold" />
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
      </Card>

      <Card>
        <CardHeader title="Concert pitch" />
        <Stepper
          onDecrease={() => changeConcertPitch(-1)}
          onIncrease={() => changeConcertPitch(1)}
          decreaseLabel="Lower concert pitch"
          increaseLabel="Raise concert pitch"
          isDecreaseDisabled={concertPitchHz <= MIN_CONCERT_PITCH_HZ}
          isIncreaseDisabled={concertPitchHz >= MAX_CONCERT_PITCH_HZ}
        >
          <Text style={styles.pitchValue}>A4 = {concertPitchHz} Hz</Text>
        </Stepper>
      </Card>
    </ScrollView>
  );
}

/** A horizontal scale from −50 to +50 cents with a moving needle and a green centre zone. */
function Needle({ cents, isInTune }: { cents: number | null; isInTune: boolean }) {
  const position = cents === null ? 50 : 50 + Math.max(-50, Math.min(50, cents));
  return (
    <View style={styles.scale} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <View style={styles.centreZone} />
      {[-40, -30, -20, -10, 10, 20, 30, 40].map((tick) => (
        <View key={tick} style={[styles.tick, { left: `${50 + tick}%` }]} />
      ))}
      <View style={[styles.centreTick]} />
      {cents !== null && <View style={[styles.needle, { left: `${position}%` }, isInTune && styles.needleInTune]} />}
    </View>
  );
}

const IN_TUNE_COLOR = '#3FBF7F';

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl },
  readout: { alignItems: 'center', gap: 4, paddingTop: SPACING.sm },
  noteName: { color: COLORS.textPrimary, fontSize: 88, fontWeight: '800', lineHeight: 96 },
  inTune: { color: IN_TUNE_COLOR },
  octave: { fontSize: 28, color: COLORS.textSecondary },
  detail: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body, fontFamily: FONT_FAMILY.mono },
  scale: { height: 44, borderRadius: RADIUS.sm, backgroundColor: COLORS.surfaceRaised, overflow: 'hidden' },
  centreZone: { position: 'absolute', left: '45%', width: '10%', top: 0, bottom: 0, backgroundColor: 'rgba(63, 191, 127, 0.18)' },
  tick: { position: 'absolute', top: 14, bottom: 14, width: 1, backgroundColor: COLORS.border },
  centreTick: { position: 'absolute', left: '50%', top: 6, bottom: 6, width: 2, marginLeft: -1, backgroundColor: COLORS.textMuted },
  needle: { position: 'absolute', top: 2, bottom: 2, width: 4, marginLeft: -2, borderRadius: 2, backgroundColor: COLORS.accent },
  needleInTune: { backgroundColor: IN_TUNE_COLOR },
  scaleLabels: { flexDirection: 'row', justifyContent: 'space-between', marginTop: -SPACING.sm },
  scaleLabel: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption },
  error: { color: COLORS.release, fontSize: FONT_SIZE.caption + 1, lineHeight: 18 },
  noteGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs },
  note: { width: '15.5%', aspectRatio: 1, borderRadius: RADIUS.md, backgroundColor: COLORS.surfaceRaised, alignItems: 'center', justifyContent: 'center' },
  noteActive: { backgroundColor: COLORS.accent },
  noteLabel: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontWeight: '700' },
  noteLabelActive: { color: COLORS.onAccent },
  pressed: { opacity: 0.7 },
  pitchValue: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontFamily: FONT_FAMILY.mono },
});
