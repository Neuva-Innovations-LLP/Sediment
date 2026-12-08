/**
 * ui/components/analysis-panel.tsx
 *
 * "Find key and tempo" on the idea page. Runs the on-phone analysis of the
 * main recording and shows key, tempo (with half and double time to pick
 * from), tuning and loudness, each with how sure it is. "Use" copies the key
 * and chosen tempo onto the idea. The analysis itself is passed in, so this
 * component does no file work.
 */

import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { formatShortKey } from '@/core/musical-details';
import { describeConfidence, getTempoAlternatives, type AudioAnalysis } from '@/engines/audio-analysis';
import { AppButton } from '@/ui/components/app-button';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SPACING, TYPE } from '@/ui/theme';

interface AnalysisPanelProps {
  analyseAsync: () => Promise<AudioAnalysis>;
  onUse: (musicalKey: string | null, tempoBpm: number | null) => void;
}

/** Where the panel is. */
type PanelState = { status: 'idle' } | { status: 'running' } | { status: 'failed' } | { status: 'done'; analysis: AudioAnalysis };

/** Peak level above which a recording is probably clipping. */
const CLIPPING_PEAK_DB = -0.3;

/** Button, then results. */
export function AnalysisPanel({ analyseAsync, onUse }: AnalysisPanelProps) {
  const [state, setState] = useState<PanelState>({ status: 'idle' });
  const [chosenTempo, setChosenTempo] = useState<number | null>(null);

  const run = async () => {
    setState({ status: 'running' });
    try {
      const analysis = await analyseAsync();
      setChosenTempo(analysis.tempo?.bpm ?? null);
      setState({ status: 'done', analysis });
    } catch (caughtError) {
      console.warn('[analysis] failed:', caughtError);
      setState({ status: 'failed' });
    }
  };

  if (state.status === 'idle' || state.status === 'failed') {
    return (
      <View style={styles.idle}>
        <AppButton label="Find key and tempo" icon="wave" onPress={run} />
        {state.status === 'failed' && <Text style={styles.error}>Couldn’t read this recording. Try again, or set them by hand.</Text>}
      </View>
    );
  }

  if (state.status === 'running') {
    return (
      <View style={[styles.panel, styles.running]}>
        <ActivityIndicator color={COLORS.accent} />
        <Text style={styles.runningText}>Listening… this takes a few seconds.</Text>
      </View>
    );
  }

  const { analysis } = state;
  const tempoOptions = analysis.tempo ? [analysis.tempo.bpm, ...getTempoAlternatives(analysis.tempo.bpm)] : [];
  const canUse = analysis.key !== null || chosenTempo !== null;

  return (
    <View style={styles.panel}>
      <Text style={TYPE.label}>What Sediment heard</Text>

      <ResultRow
        label="Key"
        value={analysis.key ? analysis.key.musicalKey : 'Not clear'}
        note={analysis.key ? `${describeConfidence(analysis.key.confidence)} · or ${formatShortKey(analysis.key.runnerUp)}` : 'Too little pitched sound'}
      />

      <View style={styles.row}>
        <Text style={styles.rowLabel}>Tempo</Text>
        <View style={styles.rowBody}>
          {analysis.tempo ? (
            <>
              <View style={styles.chips}>
                {tempoOptions.map((tempo) => (
                  <Pressable
                    key={tempo}
                    accessibilityRole="radio"
                    accessibilityState={{ selected: chosenTempo === tempo }}
                    accessibilityLabel={`${tempo} beats per minute`}
                    onPress={() => setChosenTempo(tempo)}
                    style={[styles.chip, chosenTempo === tempo && styles.chipSelected]}
                  >
                    <Text style={[styles.chipText, chosenTempo === tempo && styles.chipTextSelected]}>{tempo}</Text>
                  </Pressable>
                ))}
              </View>
              <Text style={styles.note}>{describeConfidence(analysis.tempo.confidence)} · pick half or double time if it feels that way</Text>
            </>
          ) : (
            <Text style={styles.rowValue}>No steady beat</Text>
          )}
        </View>
      </View>

      <ResultRow
        label="Tuning"
        value={analysis.tuningCents === null ? '—' : formatTuning(analysis.tuningCents)}
        note={analysis.tuningCents === null ? null : `A = ${(440 * 2 ** (analysis.tuningCents / 1200)).toFixed(1)} Hz`}
      />
      <ResultRow
        label="Level"
        value={`${analysis.rmsDb.toFixed(0)} dB average`}
        note={analysis.peakDb >= CLIPPING_PEAK_DB ? `Peaks at ${analysis.peakDb.toFixed(1)} dB: may be clipping` : `Peaks at ${analysis.peakDb.toFixed(1)} dB`}
      />

      <View style={styles.buttons}>
        <AppButton label="Again" variant="ghost" onPress={run} style={styles.flexButton} />
        <AppButton label="Use" variant="primary" isDisabled={!canUse} onPress={() => onUse(analysis.key?.musicalKey ?? null, chosenTempo)} style={styles.flexButton} />
      </View>
      <Text style={styles.footnote}>Worked out on this phone. Best on full mixes; hums and solo voice give rougher answers.</Text>
    </View>
  );
}

/** "+12 cents sharp", "in tune", "−8 cents flat". */
function formatTuning(tuningCents: number): string {
  if (Math.abs(tuningCents) <= 3) return 'In tune (A = 440)';
  return tuningCents > 0 ? `${tuningCents} cents sharp` : `${-tuningCents} cents flat`;
}

/** One labelled result. */
function ResultRow({ label, value, note }: { label: string; value: string; note: string | null }) {
  return (
    <View style={styles.row}>
      <Text style={styles.rowLabel}>{label}</Text>
      <View style={styles.rowBody}>
        <Text style={styles.rowValue}>{value}</Text>
        {note && <Text style={styles.note}>{note}</Text>}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  idle: { gap: SPACING.xs },
  error: { color: COLORS.release, fontSize: FONT_SIZE.caption },
  panel: { gap: SPACING.md, padding: SPACING.md, borderRadius: RADIUS.md, borderWidth: HAIRLINE_WIDTH, borderColor: COLORS.border },
  running: { flexDirection: 'row', alignItems: 'center' },
  runningText: { color: COLORS.textSecondary, fontSize: FONT_SIZE.body },
  row: { flexDirection: 'row', gap: SPACING.md },
  rowLabel: { width: 64, color: COLORS.textMuted, fontSize: FONT_SIZE.caption, paddingTop: 3 },
  rowBody: { flex: 1, gap: 4 },
  rowValue: { color: COLORS.textPrimary, fontSize: FONT_SIZE.bodyLarge, fontWeight: '600' },
  note: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption },
  chips: { flexDirection: 'row', gap: SPACING.sm },
  chip: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs + 2, borderRadius: RADIUS.pill, backgroundColor: COLORS.surfaceRaised },
  chipSelected: { backgroundColor: COLORS.accent },
  chipText: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, fontFamily: FONT_FAMILY.mono },
  chipTextSelected: { color: COLORS.onAccent },
  buttons: { flexDirection: 'row', gap: SPACING.sm },
  flexButton: { flex: 1 },
  footnote: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption },
});
