/**
 * app/tool/transpose.tsx
 *
 * Transpose: paste or type a chord sheet (chord lines over lyrics, or
 * [bracketed] chords inline), move it up or down in semitones, and see the
 * result at once, with the old and new key and a capo tip. The result can be
 * shared as text or saved as a new idea. Lyrics are never changed.
 * The work is done by engines/chord-theory.ts.
 */

import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { parseMusicalKey, transposeMusicalKey } from '@/core/musical-details';
import { getCapoOptions, guessSheetKey, transposeChordSheet, type Spelling } from '@/engines/chord-theory';
import { useTextIdeaActions } from '@/hooks/use-text-idea-actions';
import { AppButton } from '@/ui/components/app-button';
import { Card } from '@/ui/components/card';
import { ChoiceChips } from '@/ui/components/choice-chips';
import { Stepper } from '@/ui/components/stepper';
import { KeyboardAvoider } from '@/ui/components/keyboard-avoider';
import { COLORS, FONT_FAMILY, FONT_SIZE, RADIUS, SPACING, TEXT_BOX_MAX_HEIGHT, TYPE } from '@/ui/theme';

const SPELLINGS: { value: Spelling; label: string }[] = [
  { value: 'common', label: 'Usual' },
  { value: 'sharps', label: 'Sharps ♯' },
  { value: 'flats', label: 'Flats ♭' },
];

const EXAMPLE = 'G        D         Em      C\nWrite or paste your chords over the words\n\nOr inline: [Am]like [F]this';

export default function TransposeScreen() {
  const { shareTextAsync, saveTextAsIdeaAsync } = useTextIdeaActions('transpose');
  const [sheet, setSheet] = useState('');
  const [semitones, setSemitones] = useState(0);
  const [spelling, setSpelling] = useState<Spelling>('common');

  const source = sheet.trim() ? sheet : '';
  const result = source ? transposeChordSheet(source, semitones, spelling) : '';
  const fromKey = source ? guessSheetKey(source) : null;
  const toKey = fromKey ? transposeMusicalKey(fromKey, semitones) : null;
  const capoTip = (() => {
    const parsed = parseMusicalKey(toKey);
    if (!parsed) return null;
    return getCapoOptions(parsed.keyRoot, parsed.keyQuality).find((option) => option.capo > 0 && option.isEasy) ?? null;
  })();

  return (
    <KeyboardAvoider style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <TextInput
          style={styles.input}
          value={sheet}
          onChangeText={setSheet}
          placeholder={EXAMPLE}
          placeholderTextColor={COLORS.textMuted}
          multiline
          autoCapitalize="none"
          autoCorrect={false}
          accessibilityLabel="Chord sheet to transpose"
        />

        <Card>
          <Stepper
            onDecrease={() => setSemitones((value) => Math.max(-11, value - 1))}
            onIncrease={() => setSemitones((value) => Math.min(11, value + 1))}
            decreaseLabel="Down a semitone"
            increaseLabel="Up a semitone"
          >
            <Text style={styles.shiftValue}>{semitones === 0 ? 'Original key' : `${semitones > 0 ? '+' : '−'}${Math.abs(semitones)} semitone${Math.abs(semitones) === 1 ? '' : 's'}`}</Text>
            {fromKey && toKey && <Text style={styles.keyChange}>{semitones === 0 ? fromKey : `${fromKey} → ${toKey}`}</Text>}
          </Stepper>
          <ChoiceChips choices={SPELLINGS} value={spelling} onChange={setSpelling} />
          {capoTip && semitones !== 0 && (
            <Text style={styles.hint}>
              On guitar: capo {capoTip.capo} and play {capoTip.shapeKey} shapes.
            </Text>
          )}
        </Card>

        {result ? (
          <>
            <Text style={TYPE.label}>Result</Text>
            <View style={styles.resultBox}>
              <Text style={styles.result} selectable>
                {result}
              </Text>
            </View>
            <View style={styles.buttonRow}>
              <AppButton label="Share" style={styles.flexButton} onPress={() => void shareTextAsync(result)} />
              <AppButton label="Save as idea" variant="primary" style={styles.flexButton} onPress={() => void saveTextAsIdeaAsync(result)} />
            </View>
            <AppButton label="Keep editing the result" variant="ghost" onPress={() => {
              setSheet(result);
              setSemitones(0);
            }} />
          </>
        ) : (
          <Text style={styles.hint}>Chord lines (only chords on the line) and [bracketed] chords are moved; everything else stays as you wrote it.</Text>
        )}
      </ScrollView>
    </KeyboardAvoider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl },
  input: {
    minHeight: 160,
    maxHeight: TEXT_BOX_MAX_HEIGHT, // longer sheets scroll inside the box
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    color: COLORS.textPrimary,
    fontSize: FONT_SIZE.body,
    fontFamily: FONT_FAMILY.mono,
    lineHeight: 22,
    textAlignVertical: 'top',
  },
  shiftValue: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontWeight: '700' },
  keyChange: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption + 1 },
  hint: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption + 1, lineHeight: 18 },
  resultBox: { padding: SPACING.md, borderRadius: RADIUS.md, backgroundColor: COLORS.surface },
  result: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontFamily: FONT_FAMILY.mono, lineHeight: 22 },
  buttonRow: { flexDirection: 'row', gap: SPACING.sm },
  flexButton: { flex: 1 },
});
