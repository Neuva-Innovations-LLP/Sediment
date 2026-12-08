/**
 * app/tool/lyrics.tsx
 *
 * Lyric pad: a place to draft lines and see, as you type, how many syllables
 * each line has (to fit the melody and match verses) and which lines rhyme
 * (letters A, B, C… in colour, showing the scheme). Estimates come from
 * engines/lyric-tools.ts and work offline on any English word.
 * "Share" sends the lines as text and "Save as idea" keeps them in Sediment
 * as a new lyric idea (the same two actions as Transpose). The draft
 * also stays here while the app is open, if you leave and come back.
 */

import { useState } from 'react';
import { ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';

import { analyseLyrics } from '@/engines/lyric-tools';
import { useTextIdeaActions } from '@/hooks/use-text-idea-actions';
import { AppButton } from '@/ui/components/app-button';
import { Card, CardHeader } from '@/ui/components/card';
import { KeyboardAvoider } from '@/ui/components/keyboard-avoider';
import { COLORS, FONT_FAMILY, FONT_SIZE, RADIUS, SPACING, TEXT_BOX_MAX_HEIGHT } from '@/ui/theme';

/** Rhyme letter colours, in order (A, B, C…), repeating after six. */
const RHYME_COLORS = ['#E8A33D', '#5BA8E0', '#7CC47F', '#D9739B', '#A88BE0', '#4FC1B6'];

/** The draft, kept while the app runs so leaving the page doesn't lose it. */
let keptDraft = '';

export default function LyricPadScreen() {
  const { shareTextAsync, saveTextAsIdeaAsync } = useTextIdeaActions('lyric-pad');
  const [draft, setDraftState] = useState(keptDraft);
  const lines = analyseLyrics(draft);
  const writtenLines = lines.filter((line) => line.text.trim());
  const scheme = writtenLines.map((line) => line.rhymeLetter ?? '·').join('');

  const setDraft = (text: string) => {
    keptDraft = text;
    setDraftState(text);
  };

  const saveAsIdeaAsync = async () => {
    if (await saveTextAsIdeaAsync(draft)) setDraft('');
  };

  return (
    <KeyboardAvoider style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <TextInput
          style={styles.input}
          value={draft}
          onChangeText={setDraft}
          placeholder={'Write a line…\nand the next one'}
          placeholderTextColor={COLORS.textMuted}
          multiline
          accessibilityLabel="Lyrics"
        />

        {writtenLines.length > 0 ? (
          <Card style={styles.card}>
            <CardHeader
              title="Syllables and rhymes"
              meta={
                <Text style={styles.scheme} numberOfLines={1}>
                  {scheme}
                </Text>
              }
            />
            {lines.map((line, index) =>
              line.text.trim() ? (
                <View key={index} style={styles.lineRow} accessible accessibilityLabel={`${line.syllables} syllables${line.rhymeLetter ? `, rhyme ${line.rhymeLetter}` : ''}: ${line.text}`}>
                  <Text style={styles.syllables}>{line.syllables}</Text>
                  <Text style={styles.lineText} numberOfLines={2}>
                    {line.text.trim()}
                  </Text>
                  <View style={[styles.rhymeBadge, line.rhymeLetter ? { backgroundColor: RHYME_COLORS[(line.rhymeLetter.charCodeAt(0) - 65) % RHYME_COLORS.length] } : styles.noRhyme]}>
                    <Text style={styles.rhymeLetter}>{line.rhymeLetter ?? ''}</Text>
                  </View>
                </View>
              ) : (
                <View key={index} style={styles.stanzaBreak} />
              )
            )}
            <Text style={styles.hint}>Counts and rhymes are worked out from spelling, so now and then one is a syllable off.</Text>
          </Card>
        ) : (
          <Text style={styles.hint}>Each line shows its syllable count; lines that rhyme get the same letter and colour.</Text>
        )}

        <View style={styles.buttonRow}>
          <AppButton label="Share" style={styles.flexButton} isDisabled={!draft.trim()} onPress={() => void shareTextAsync(draft)} />
          <AppButton label="Save as idea" variant="primary" style={styles.flexButton} isDisabled={!draft.trim()} onPress={() => void saveAsIdeaAsync()} />
        </View>
      </ScrollView>
    </KeyboardAvoider>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: COLORS.background },
  content: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: SPACING.xxl },
  input: {
    minHeight: 200,
    maxHeight: TEXT_BOX_MAX_HEIGHT, // longer drafts scroll inside the box
    padding: SPACING.md,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surface,
    color: COLORS.textPrimary,
    fontSize: FONT_SIZE.bodyLarge,
    lineHeight: 28,
    textAlignVertical: 'top',
  },
  card: { gap: SPACING.sm },
  scheme: { flex: 1, textAlign: 'right', color: COLORS.textSecondary, fontSize: FONT_SIZE.caption + 1, fontFamily: FONT_FAMILY.mono, letterSpacing: 1 },
  lineRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  syllables: { width: 28, color: COLORS.accent, fontSize: FONT_SIZE.body, fontWeight: '800', fontFamily: FONT_FAMILY.mono, textAlign: 'right' },
  lineText: { flex: 1, color: COLORS.textPrimary, fontSize: FONT_SIZE.body },
  rhymeBadge: { width: 24, height: 24, borderRadius: 12, alignItems: 'center', justifyContent: 'center' },
  noRhyme: { backgroundColor: 'transparent' },
  rhymeLetter: { color: '#111', fontSize: FONT_SIZE.caption, fontWeight: '800' },
  stanzaBreak: { height: SPACING.sm },
  hint: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption + 1, lineHeight: 18 },
  buttonRow: { flexDirection: 'row', gap: SPACING.sm },
  flexButton: { flex: 1 },
});
