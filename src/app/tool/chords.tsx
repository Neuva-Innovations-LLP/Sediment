/**
 * app/tool/chords.tsx
 *
 * Chords & keys, for writing a song's harmony:
 * - pick a key (12 roots, major or minor; the same picker as a song's key),
 * - its seven chords with numerals and notes; tap one to hear it ring,
 * - well-known progressions in that key; tap one to hear it loop, a bar per
 *   chord, at the tempo set here,
 * - capo positions: which easy shapes sound in this key on guitar,
 * - the relative major or minor (same chords, different home).
 * The theory is in engines/chord-theory.ts; sounds are generated on the phone
 * and play alongside the music player.
 */

import { useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

import { clampTempoBpm, type KeyQuality, type KeyRoot } from '@/core/musical-details';
import { getCapoOptions, getDiatonicChords, getProgressions, type DiatonicChord } from '@/engines/chord-theory';
import { useLoopingSound } from '@/hooks/use-looping-sound';
import { getChordLoopUri } from '@/services/generated-sounds';
import { Card, CardHeader } from '@/ui/components/card';
import { KeyPicker } from '@/ui/components/key-picker';
import { Stepper } from '@/ui/components/stepper';
import { Icon } from '@/ui/icons';
import { COLORS, FONT_FAMILY, FONT_SIZE, RADIUS, SPACING } from '@/ui/theme';

/** Tempo steps for progression playback. */
const TEMPO_STEP = 10;

export default function ChordsScreen() {
  const [keyRoot, setKeyRoot] = useState<KeyRoot>('C');
  const [keyQuality, setKeyQuality] = useState<KeyQuality>('major');
  const [bpm, setBpm] = useState(90);
  const sound = useLoopingSound();

  const chords = getDiatonicChords(keyRoot, keyQuality);
  const progressions = getProgressions(keyRoot, keyQuality);
  const capoOptions = getCapoOptions(keyRoot, keyQuality).filter((option) => option.capo > 0 && option.isEasy);
  const relative = keyQuality === 'major' ? chords[5] : chords[2];

  /** Plays a loop, or stops it if it's the one playing. */
  const toggleLoop = (key: string, loopChords: readonly DiatonicChord[], loopBpm: number) => {
    if (sound.playingKey === key) {
      sound.stop();
      return;
    }
    sound.playLoop(key, getChordLoopUri(loopChords, loopBpm));
  };

  const changeKey = (nextRoot: KeyRoot, nextQuality: KeyQuality) => {
    sound.stop();
    setKeyRoot(nextRoot);
    setKeyQuality(nextQuality);
  };

  const changeTempo = (step: number) => {
    sound.stop();
    setBpm((current) => clampTempoBpm(current + step));
  };

  return (
    <ScrollView style={styles.screen} contentContainerStyle={styles.content}>
      <Card>
        <CardHeader title="Key" />
        <KeyPicker keyRoot={keyRoot} keyQuality={keyQuality} onChangeRoot={(root) => changeKey(root, keyQuality)} onChangeQuality={(quality) => changeKey(keyRoot, quality)} />
        <Text style={styles.hint}>
          Relative {keyQuality === 'major' ? 'minor' : 'major'}: {relative.name.replace('m', '')} {keyQuality === 'major' ? 'minor' : 'major'}, the same chords with a different home.
        </Text>
      </Card>

      <Card>
        <CardHeader title={`Chords in ${keyRoot} ${keyQuality}`} meta="Tap to hear" />
        <View style={styles.chordGrid}>
          {chords.map((chord) => {
            const key = `chord-${chord.name}`;
            const isPlaying = sound.playingKey === key;
            return (
              <Pressable
                key={chord.numeral}
                accessibilityRole="button"
                accessibilityLabel={`${chord.numeral}, ${chord.name}: ${chord.notes.join(', ')}`}
                accessibilityState={{ selected: isPlaying }}
                onPress={() => toggleLoop(key, [chord], 60)}
                style={({ pressed }) => [styles.chord, isPlaying && styles.chordActive, pressed && styles.pressed]}
              >
                <Text style={[styles.numeral, isPlaying && styles.chordTextActive]}>{chord.numeral}</Text>
                <Text style={[styles.chordName, isPlaying && styles.chordTextActive]}>{chord.name}</Text>
                <Text style={[styles.chordNotes, isPlaying && styles.chordTextActive]}>{chord.notes.join(' ')}</Text>
              </Pressable>
            );
          })}
        </View>
      </Card>

      <Card>
        <CardHeader title="Progressions" meta="Tap to loop" />
        <Stepper onDecrease={() => changeTempo(-TEMPO_STEP)} onIncrease={() => changeTempo(TEMPO_STEP)} decreaseLabel={`Slower by ${TEMPO_STEP}`} increaseLabel={`Faster by ${TEMPO_STEP}`}>
          <Text style={styles.tempoValue}>{bpm} BPM</Text>
        </Stepper>
        {progressions.map(({ progression, chords: progressionChords }) => {
          const key = `progression-${progression.name}-${keyRoot}-${keyQuality}`;
          const isPlaying = sound.playingKey === key;
          return (
            <Pressable
              key={progression.name}
              accessibilityRole="button"
              accessibilityLabel={`${isPlaying ? 'Stop' : 'Play'} ${progression.name}: ${progressionChords.map((chord) => chord.name).join(', ')}`}
              onPress={() => toggleLoop(key, progressionChords, bpm)}
              style={({ pressed }) => [styles.progression, isPlaying && styles.progressionActive, pressed && styles.pressed]}
            >
              <Icon name={isPlaying ? 'pause' : 'play'} size={18} color={isPlaying ? COLORS.accent : COLORS.textSecondary} />
              <View style={styles.progressionText}>
                <Text style={styles.progressionChords}>{progressionChords.map((chord) => chord.name).join('  ')}</Text>
                <Text style={styles.progressionMeta}>
                  {progression.name} · {progression.description}
                </Text>
              </View>
            </Pressable>
          );
        })}
      </Card>

      <Card>
        <CardHeader title="Capo" />
        {capoOptions.length === 0 ? (
          <Text style={styles.hint}>Play it open: this key’s chords are easy shapes already, or use barre chords.</Text>
        ) : (
          capoOptions.map((option) => (
            <View key={option.capo} style={styles.capoRow}>
              <Text style={styles.capoNumber}>Capo {option.capo}</Text>
              <Text style={styles.capoText}>play {option.shapeKey} shapes</Text>
            </View>
          ))
        )}
        <Text style={styles.hint}>A capo raises every chord: put it on the fret shown and play the easier shapes.</Text>
      </Card>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl },
  hint: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption + 1, lineHeight: 18 },
  chordGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  chord: { width: '23%', paddingVertical: SPACING.sm, borderRadius: RADIUS.md, backgroundColor: COLORS.surfaceRaised, alignItems: 'center', gap: 2 },
  chordActive: { backgroundColor: COLORS.accent },
  numeral: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  chordName: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontWeight: '800' },
  chordNotes: { color: COLORS.textSecondary, fontSize: 10, fontFamily: FONT_FAMILY.mono },
  chordTextActive: { color: COLORS.onAccent },
  pressed: { opacity: 0.7 },
  tempoValue: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontWeight: '700', fontFamily: FONT_FAMILY.mono },
  progression: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, padding: SPACING.sm, borderRadius: RADIUS.md, backgroundColor: COLORS.surfaceRaised },
  progressionActive: { borderWidth: 1, borderColor: COLORS.accent },
  progressionText: { flex: 1, gap: 2 },
  progressionChords: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontWeight: '700' },
  progressionMeta: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption },
  capoRow: { flexDirection: 'row', gap: SPACING.md, alignItems: 'baseline' },
  capoNumber: { width: 72, color: COLORS.accent, fontSize: FONT_SIZE.body, fontWeight: '700' },
  capoText: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body },
});
