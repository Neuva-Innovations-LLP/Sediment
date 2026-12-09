/**
 * ui/components/equalizer-panel.tsx
 *
 * The equaliser in Settings: an on/off switch, presets, the response curve,
 * and five vertical sliders (Bass … Air, ±12 dB). Drag a slider, or tap
 * a point on it; accessibility actions step by 1 dB. While the switch is off
 * the sliders are locked (dimmed, they ignore touches); a preset turns the
 * equaliser on. Controlled: the parent
 * stores the settings, and onChange fires when a drag ends, not on every move;
 * onLiveChange fires on every move, so the music can follow the finger.
 * The maths is in engines/equalizer.ts.
 */

import { useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, View, type GestureResponderEvent, type LayoutChangeEvent } from 'react-native';
import Svg, { Line, Path } from 'react-native-svg';

import {
  clampGainDb,
  EQUALIZER_BANDS,
  EQUALIZER_PRESETS,
  EQUALIZER_STEP_DB,
  findEqualizerPreset,
  getEqualizerResponseDb,
  getResponseFrequencies,
  MAX_EQUALIZER_GAIN_DB,
  type EqualizerSettings,
} from '@/engines/equalizer';
import { useDragScrollLock } from '@/ui/components/lockable-scroll-view';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SPACING } from '@/ui/theme';

interface EqualizerPanelProps {
  value: EqualizerSettings;
  onChange: (settings: EqualizerSettings) => void;
  /** Every step of a drag, before it is saved (to hear it at once). */
  onLiveChange?: (settings: EqualizerSettings) => void;
}

/** Slider track height. */
const SLIDER_HEIGHT = 132;
/** Curve height. */
const CURVE_HEIGHT = 64;
/** Points along the curve. */
const CURVE_POINT_COUNT = 48;
/** Thumb diameter. */
const THUMB_SIZE = 18;

/** Switch, presets, curve and sliders. */
export function EqualizerPanel({ value, onChange, onLiveChange }: EqualizerPanelProps) {
  // Gains being dragged, shown before they are saved.
  const [draftGains, setDraftGains] = useState<number[] | null>(null);
  const [curveWidth, setCurveWidth] = useState(0);
  const gainsDb = draftGains ?? value.gainsDb;
  const activePreset = findEqualizerPreset(gainsDb);
  const isDimmed = !value.isEnabled;

  const setBandGain = (bandIndex: number, gainDb: number) => {
    const nextGains = gainsDb.map((current, index) => (index === bandIndex ? clampGainDb(gainDb) : current));
    setDraftGains(nextGains);
    onLiveChange?.({ ...value, gainsDb: nextGains });
    return nextGains;
  };
  const commit = (nextGains: number[]) => {
    setDraftGains(null);
    onChange({ ...value, gainsDb: nextGains });
  };

  return (
    <View style={styles.panel}>
      <View style={styles.switchRow}>
        <Text style={styles.switchLabel}>Use the equaliser</Text>
        <Switch
          value={value.isEnabled}
          onValueChange={(isEnabled) => onChange({ ...value, isEnabled })}
          trackColor={{ true: COLORS.accent, false: COLORS.surfaceRaised }}
          accessibilityLabel="Use the equaliser"
        />
      </View>

      <View style={[styles.body, isDimmed && styles.dimmed]}>
        <View style={styles.presetRow}>
          {EQUALIZER_PRESETS.map((preset) => {
            const isSelected = activePreset?.id === preset.id;
            return (
              <Pressable
                key={preset.id}
                accessibilityRole="radio"
                accessibilityState={{ selected: isSelected }}
                onPress={() => onChange({ isEnabled: true, gainsDb: [...preset.gainsDb] })}
                style={[styles.preset, isSelected && styles.presetSelected]}
              >
                <Text style={[styles.presetText, isSelected && styles.presetTextSelected]}>{preset.name}</Text>
              </Pressable>
            );
          })}
        </View>

        <View style={styles.curve} onLayout={(event: LayoutChangeEvent) => setCurveWidth(event.nativeEvent.layout.width)}>
          {curveWidth > 0 && <ResponseCurve gainsDb={gainsDb} width={curveWidth} />}
        </View>

        <View style={styles.sliders}>
          {EQUALIZER_BANDS.map((band, bandIndex) => (
            <BandSlider
              key={band.label}
              label={band.label}
              frequencyHz={band.frequencyHz}
              gainDb={gainsDb[bandIndex] ?? 0}
              isDisabled={isDimmed}
              onDrag={(gainDb) => setBandGain(bandIndex, gainDb)}
              onRelease={(gainDb) => commit(setBandGain(bandIndex, gainDb))}
            />
          ))}
        </View>
      </View>
    </View>
  );
}

/** The combined response, 20 Hz – 20 kHz, ±12 dB, with a 0 dB line. */
function ResponseCurve({ gainsDb, width }: { gainsDb: number[]; width: number }) {
  const frequencies = getResponseFrequencies(CURVE_POINT_COUNT);
  const toY = (gainDb: number) => CURVE_HEIGHT / 2 - (Math.max(-MAX_EQUALIZER_GAIN_DB, Math.min(MAX_EQUALIZER_GAIN_DB, gainDb)) / MAX_EQUALIZER_GAIN_DB) * (CURVE_HEIGHT / 2 - 3);
  const path = frequencies
    .map((frequency, pointIndex) => {
      const x = (pointIndex / (CURVE_POINT_COUNT - 1)) * width;
      return `${pointIndex === 0 ? 'M' : 'L'} ${x.toFixed(1)} ${toY(getEqualizerResponseDb(gainsDb, frequency)).toFixed(1)}`;
    })
    .join(' ');
  return (
    <Svg width={width} height={CURVE_HEIGHT}>
      <Line x1={0} y1={CURVE_HEIGHT / 2} x2={width} y2={CURVE_HEIGHT / 2} stroke={COLORS.border} strokeWidth={1} />
      <Path d={path} stroke={COLORS.accent} strokeWidth={2} fill="none" strokeLinejoin="round" />
    </Svg>
  );
}

interface BandSliderProps {
  label: string;
  frequencyHz: number;
  gainDb: number;
  /** Locked while the equaliser is off. */
  isDisabled: boolean;
  onDrag: (gainDb: number) => void;
  onRelease: (gainDb: number) => void;
}

/** One vertical slider: top is +12 dB, bottom −12 dB. */
function BandSlider({ label, frequencyHz, gainDb, isDisabled, onDrag, onRelease }: BandSliderProps) {
  const dragLock = useDragScrollLock();
  const gainFromY = (locationY: number) => {
    const ratio = Math.min(Math.max(locationY / SLIDER_HEIGHT, 0), 1);
    return clampGainDb((0.5 - ratio) * 2 * MAX_EQUALIZER_GAIN_DB);
  };
  const handleMove = (event: GestureResponderEvent) => onDrag(gainFromY(event.nativeEvent.locationY));
  const handleGrant = (event: GestureResponderEvent) => {
    dragLock.begin();
    handleMove(event);
  };
  const handleRelease = (event: GestureResponderEvent) => {
    dragLock.end();
    onRelease(gainFromY(event.nativeEvent.locationY));
  };

  const thumbTop = (0.5 - gainDb / (2 * MAX_EQUALIZER_GAIN_DB)) * SLIDER_HEIGHT - THUMB_SIZE / 2;
  const fillTop = Math.min(SLIDER_HEIGHT / 2, thumbTop + THUMB_SIZE / 2);
  const fillHeight = Math.abs(thumbTop + THUMB_SIZE / 2 - SLIDER_HEIGHT / 2);
  const frequencyLabel = frequencyHz >= 1000 ? `${frequencyHz / 1000}k` : String(frequencyHz);

  return (
    <View style={styles.band}>
      <Text style={styles.bandValue}>{gainDb > 0 ? `+${gainDb}` : gainDb}</Text>
      <View
        style={styles.track}
        onStartShouldSetResponder={() => !isDisabled}
        onMoveShouldSetResponder={() => !isDisabled}
        onResponderTerminationRequest={() => false}
        onResponderGrant={handleGrant}
        onResponderMove={handleMove}
        onResponderRelease={handleRelease}
        onResponderTerminate={(event) => {
          dragLock.end();
          onRelease(gainFromY(event.nativeEvent.locationY));
        }}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={`${label}, ${frequencyLabel} hertz`}
        accessibilityValue={{ text: `${gainDb} decibels` }}
        accessibilityState={{ disabled: isDisabled }}
        accessibilityHint={isDisabled ? 'Turn on the equaliser to change it' : undefined}
        accessibilityActions={isDisabled ? [] : [{ name: 'increment' }, { name: 'decrement' }]}
        onAccessibilityAction={(event) => !isDisabled && onRelease(gainDb + (event.nativeEvent.actionName === 'increment' ? EQUALIZER_STEP_DB : -EQUALIZER_STEP_DB))}
      >
        <View style={styles.trackLine} pointerEvents="none" />
        <View style={styles.centreMark} pointerEvents="none" />
        <View style={[styles.trackFill, { top: fillTop, height: fillHeight }]} pointerEvents="none" />
        <View style={[styles.thumb, { top: thumbTop }]} pointerEvents="none" />
      </View>
      <Text style={styles.bandLabel}>{label}</Text>
      <Text style={styles.bandFrequency}>{frequencyLabel}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: { gap: SPACING.md },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: SPACING.md },
  switchLabel: { color: COLORS.textPrimary, fontSize: FONT_SIZE.body, flex: 1 },
  body: { gap: SPACING.md },
  dimmed: { opacity: 0.45 },
  presetRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs + 2 },
  preset: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.xs + 2, borderRadius: RADIUS.pill, backgroundColor: COLORS.surfaceRaised },
  presetSelected: { backgroundColor: COLORS.accent },
  presetText: { color: COLORS.textPrimary, fontSize: FONT_SIZE.caption + 1, fontWeight: '600' },
  presetTextSelected: { color: COLORS.onAccent },
  curve: { height: CURVE_HEIGHT, borderRadius: RADIUS.sm, borderWidth: HAIRLINE_WIDTH, borderColor: COLORS.border, overflow: 'hidden' },
  sliders: { flexDirection: 'row', justifyContent: 'space-between' },
  band: { flex: 1, alignItems: 'center', gap: SPACING.xs },
  bandValue: { color: COLORS.textSecondary, fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  track: { width: 44, height: SLIDER_HEIGHT, alignItems: 'center' },
  trackLine: { position: 'absolute', top: 0, bottom: 0, width: 4, borderRadius: 2, backgroundColor: COLORS.surfaceRaised },
  centreMark: { position: 'absolute', top: SLIDER_HEIGHT / 2 - 1, width: 14, height: 2, backgroundColor: COLORS.border },
  trackFill: { position: 'absolute', width: 4, borderRadius: 2, backgroundColor: COLORS.accent },
  thumb: {
    position: 'absolute',
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: COLORS.textPrimary,
    borderWidth: 2,
    borderColor: COLORS.accent,
  },
  bandLabel: { color: COLORS.textPrimary, fontSize: FONT_SIZE.caption, fontWeight: '600' },
  bandFrequency: { color: COLORS.textMuted, fontSize: 10, fontFamily: FONT_FAMILY.mono },
});
