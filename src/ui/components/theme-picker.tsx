/**
 * ui/components/theme-picker.tsx
 *
 * Choosing the look in Settings: six themes, accent swatches, the custom
 * colours the user saved, and the cover style, with a small live preview
 * drawn in the chosen colours (the rest of the app only changes once the
 * choice is applied, because applying restarts the app). Controlled: the
 * parent holds the pending choice and the saved colours.
 *
 * The "+" swatch opens a colour picker (a square, a hue bar and a hex code).
 * "Save colour" adds the colour as a swatch beside the others and selects
 * it; "Cancel" puts the accent back. Long-press a saved colour to remove it.
 */

import { useState } from 'react';
import { Alert, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { normalizeHexColor } from '@/core/colors';
import { ACCENT_SWATCHES, buildThemeColors, COVER_STYLE_NAMES, COVER_STYLES, THEME_IDS, THEME_NAMES, THEMES, type ThemePreference } from '@/core/themes';
import { AppButton } from '@/ui/components/app-button';
import { ColorPicker } from '@/ui/components/color-picker';
import { CoverArt } from '@/ui/components/cover-art';
import { animateNextLayout } from '@/ui/motion';
import { COLORS, FONT_FAMILY, FONT_SIZE, HAIRLINE_WIDTH, RADIUS, SPACING } from '@/ui/theme';

interface ThemePickerProps {
  value: ThemePreference;
  onChange: (preference: ThemePreference) => void;
  /** Custom accents the user saved, oldest first. */
  savedAccents: readonly string[];
  /** Adds a colour to the saved accents. */
  onSaveAccent: (hex: string) => void;
  /** Removes a colour from the saved accents. */
  onRemoveAccent: (hex: string) => void;
}

/** Swatch diameter. */
const SWATCH_SIZE = 34;

/** Themes, accents (preset and saved), custom colour and preview. */
export function ThemePicker({ value, onChange, savedAccents, onSaveAccent, onRemoveAccent }: ThemePickerProps) {
  // Open while choosing a new colour with "+". `accentBeforeCustom` is what Cancel restores.
  const [isCustomOpen, setIsCustomOpen] = useState(false);
  const [accentBeforeCustom, setAccentBeforeCustom] = useState<string | null>(null);
  const [customText, setCustomText] = useState('');
  // Bumped when a typed hex should move the picker's thumbs.
  const [pickerVersion, setPickerVersion] = useState(0);
  const customHex = normalizeHexColor(customText);
  const previewColors = buildThemeColors(value);
  const activeAccent = previewColors.accent;

  /** Picks an existing swatch, closing the custom panel if it was open. */
  const selectAccent = (accentHex: string | null) => {
    if (isCustomOpen) {
      animateNextLayout();
      setIsCustomOpen(false);
    }
    onChange({ ...value, accentHex });
  };

  const openCustom = () => {
    if (isCustomOpen) return;
    const startHex = activeAccent.toLowerCase();
    animateNextLayout();
    setAccentBeforeCustom(value.accentHex);
    setCustomText(startHex);
    setPickerVersion((version) => version + 1);
    setIsCustomOpen(true);
  };

  const closeCustom = (accentHex: string | null) => {
    animateNextLayout();
    setIsCustomOpen(false);
    onChange({ ...value, accentHex });
  };

  const saveCustom = () => {
    if (!customHex) return;
    onSaveAccent(customHex);
    closeCustom(customHex);
  };

  const confirmRemove = (hex: string) =>
    Alert.alert('Remove this colour?', 'It goes from your saved colours. You can add it again with +.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: () => {
          animateNextLayout();
          onRemoveAccent(hex);
          if (value.accentHex === hex) onChange({ ...value, accentHex: null });
        },
      },
    ]);

  return (
    <View style={styles.picker}>
      <View style={styles.themeRow} accessibilityRole="radiogroup">
        {THEME_IDS.map((themeId) => {
          const isSelected = value.themeId === themeId;
          const theme = THEMES[themeId];
          return (
            <Pressable
              key={themeId}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${THEME_NAMES[themeId]} theme`}
              onPress={() => onChange({ ...value, themeId })}
              style={[styles.themeOption, { backgroundColor: theme.colors.background, borderColor: isSelected ? activeAccent : theme.colors.border }, isSelected && styles.themeOptionSelected]}
            >
              <View style={[styles.themeSample, { backgroundColor: theme.colors.surface }]}>
                <View style={[styles.themeSampleLine, { backgroundColor: theme.colors.textPrimary }]} />
                <View style={[styles.themeSampleLine, styles.themeSampleLineShort, { backgroundColor: theme.colors.textMuted }]} />
              </View>
              <Text style={[styles.themeName, { color: theme.colors.textPrimary }]}>{THEME_NAMES[themeId]}</Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.label}>Accent</Text>
      <View style={styles.swatchRow}>
        <Swatch
          color={THEMES[value.themeId].colors.accent}
          label="Theme default"
          isSelected={!isCustomOpen && value.accentHex === null}
          onPress={() => selectAccent(null)}
          isDefault
        />
        {ACCENT_SWATCHES.slice(1).map((swatch) => (
          <Swatch key={swatch.hex} color={swatch.hex} label={swatch.name} isSelected={!isCustomOpen && value.accentHex === swatch.hex} onPress={() => selectAccent(swatch.hex)} />
        ))}
        {savedAccents.map((savedHex) => (
          <Swatch
            key={savedHex}
            color={savedHex}
            label={`Saved colour ${savedHex}`}
            isSelected={!isCustomOpen && value.accentHex === savedHex}
            onPress={() => selectAccent(savedHex)}
            onLongPress={() => confirmRemove(savedHex)}
          />
        ))}
        <Swatch color={isCustomOpen ? (customHex ?? COLORS.surfaceRaised) : COLORS.surfaceRaised} label="Add a colour" isSelected={isCustomOpen} isCustom onPress={openCustom} />
      </View>
      {savedAccents.length > 0 && !isCustomOpen && <Text style={styles.hint}>Long-press a saved colour to remove it.</Text>}

      {isCustomOpen && (
        <View style={styles.customPanel}>
          <ColorPicker
            key={pickerVersion}
            initialHex={customHex ?? activeAccent.toLowerCase()}
            onChange={(pickedHex) => {
              setCustomText(pickedHex);
              onChange({ ...value, accentHex: pickedHex });
            }}
          />
          <View style={styles.customRow}>
            <View style={[styles.customSample, { backgroundColor: customHex ?? 'transparent' }]} />
            <TextInput
              style={styles.customInput}
              value={customText}
              onChangeText={(text) => {
                setCustomText(text);
                const typedHex = normalizeHexColor(text);
                if (typedHex) {
                  onChange({ ...value, accentHex: typedHex });
                  setPickerVersion((version) => version + 1);
                }
              }}
              placeholder="Hex code, e.g. #3FB0A3"
              placeholderTextColor={COLORS.textMuted}
              autoCapitalize="none"
              autoCorrect={false}
              maxLength={7}
              accessibilityLabel="Custom accent colour as a hex code"
            />
          </View>
          {customText.length > 0 && !customHex && <Text style={styles.error}>Use 3 or 6 hex digits, like #3FB0A3.</Text>}
          <View style={styles.customButtons}>
            <AppButton label="Cancel" variant="ghost" style={styles.customButton} onPress={() => closeCustom(accentBeforeCustom)} />
            <AppButton label="Save colour" variant="primary" style={styles.customButton} isDisabled={!customHex} onPress={saveCustom} />
          </View>
        </View>
      )}

      <Text style={styles.label}>Covers</Text>
      <View style={styles.coverStyleRow} accessibilityRole="radiogroup">
        {COVER_STYLES.map((coverStyle) => {
          const isSelected = value.coverStyle === coverStyle;
          return (
            <Pressable
              key={coverStyle}
              accessibilityRole="radio"
              accessibilityState={{ selected: isSelected }}
              accessibilityLabel={`${COVER_STYLE_NAMES[coverStyle]} covers`}
              onPress={() => onChange({ ...value, coverStyle })}
              style={[styles.coverStyleOption, isSelected && { borderColor: activeAccent }]}
            >
              <View style={styles.coverStyleSamples}>
                <CoverArt seed="style-a" musicalKey="E minor" tempoBpm={84} size={44} coverStyle={coverStyle} />
                <CoverArt seed="style-b" musicalKey="B♭ major" tempoBpm={138} size={44} coverStyle={coverStyle} />
              </View>
              <Text style={styles.coverStyleName}>{COVER_STYLE_NAMES[coverStyle]}</Text>
            </Pressable>
          );
        })}
      </View>

      {/* Preview in the pending colours. */}
      <View style={[styles.preview, { backgroundColor: previewColors.background, borderColor: previewColors.border }]}>
        <CoverArt seed="theme-preview" musicalKey="D major" tempoBpm={112} size={52} coverStyle={value.coverStyle} />
        <View style={styles.previewText}>
          <Text style={[styles.previewTitle, { color: previewColors.textPrimary }]}>Harbour Lights</Text>
          <Text style={[styles.previewSubtitle, { color: previewColors.textSecondary }]}>D · 112 bpm</Text>
          <View style={[styles.previewTrack, { backgroundColor: previewColors.surfaceRaised }]}>
            <View style={[styles.previewFill, { backgroundColor: previewColors.accent }]} />
          </View>
        </View>
        <View style={[styles.previewButton, { backgroundColor: previewColors.accent }]}>
          <Text style={[styles.previewButtonText, { color: previewColors.onAccent }]}>Play</Text>
        </View>
      </View>
    </View>
  );
}

interface SwatchProps {
  color: string;
  label: string;
  isSelected: boolean;
  isDefault?: boolean;
  /** The "add a colour" swatch, marked with a plus. */
  isCustom?: boolean;
  onPress: () => void;
  onLongPress?: () => void;
}

/** One round accent swatch. */
function Swatch({ color, label, isSelected, isDefault = false, isCustom = false, onPress, onLongPress }: SwatchProps) {
  return (
    <Pressable
      accessibilityRole={isCustom ? 'button' : 'radio'}
      accessibilityState={{ selected: isSelected }}
      accessibilityLabel={isCustom ? label : `${label} accent`}
      accessibilityHint={onLongPress ? 'Long-press to remove' : undefined}
      onPress={onPress}
      onLongPress={onLongPress}
      hitSlop={4}
      style={[styles.swatchRing, isSelected && { borderColor: COLORS.textPrimary }]}
    >
      <View style={[styles.swatch, { backgroundColor: color }, isCustom && styles.swatchCustom]}>
        {isDefault && <Text style={styles.swatchDefault}>A</Text>}
        {isCustom && <Text style={styles.swatchPlus}>+</Text>}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  picker: { gap: SPACING.md },
  themeRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  themeOption: { flexBasis: '30%', flexGrow: 1, borderRadius: RADIUS.md, borderWidth: 1.5, padding: SPACING.sm, gap: SPACING.sm },
  themeOptionSelected: { borderWidth: 2 },
  themeSample: { height: 34, borderRadius: RADIUS.sm, padding: SPACING.sm, gap: 5, justifyContent: 'center' },
  themeSampleLine: { height: 4, borderRadius: 2, width: '80%' },
  themeSampleLineShort: { width: '50%' },
  themeName: { fontSize: FONT_SIZE.caption + 1, fontWeight: '700' },
  label: { color: COLORS.textMuted, fontSize: 11, fontWeight: '700', letterSpacing: 1.2, textTransform: 'uppercase' },
  swatchRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  swatchRing: { padding: 3, borderRadius: RADIUS.pill, borderWidth: 2, borderColor: 'transparent' },
  swatch: { width: SWATCH_SIZE, height: SWATCH_SIZE, borderRadius: RADIUS.pill, alignItems: 'center', justifyContent: 'center' },
  swatchDefault: { color: '#170A03', fontSize: 12, fontWeight: '800' },
  swatchCustom: { borderWidth: 1.5, borderColor: COLORS.textSecondary, borderStyle: 'dashed' },
  swatchPlus: { color: COLORS.textPrimary, fontSize: 18, fontWeight: '600', textShadowColor: 'rgba(0,0,0,0.5)', textShadowRadius: 3 },
  hint: { color: COLORS.textMuted, fontSize: FONT_SIZE.caption, marginTop: -SPACING.xs },
  customPanel: { gap: SPACING.md },
  customButtons: { flexDirection: 'row', gap: SPACING.sm },
  customButton: { flex: 1 },
  customRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  customSample: { width: 28, height: 28, borderRadius: RADIUS.sm, borderWidth: HAIRLINE_WIDTH, borderColor: COLORS.border },
  customInput: {
    flex: 1,
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderRadius: RADIUS.md,
    backgroundColor: COLORS.surfaceRaised,
    color: COLORS.textPrimary,
    fontSize: FONT_SIZE.body,
    fontFamily: FONT_FAMILY.mono,
  },
  error: { color: COLORS.release, fontSize: FONT_SIZE.caption },
  coverStyleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.sm },
  coverStyleOption: { flexGrow: 1, flexBasis: '45%', gap: SPACING.sm, padding: SPACING.sm, borderRadius: RADIUS.md, borderWidth: 2, borderColor: COLORS.border },
  coverStyleSamples: { flexDirection: 'row', gap: SPACING.sm },
  coverStyleName: { color: COLORS.textPrimary, fontSize: FONT_SIZE.caption + 1, fontWeight: '700' },
  preview: { flexDirection: 'row', alignItems: 'center', gap: SPACING.md, padding: SPACING.md, borderRadius: RADIUS.md, borderWidth: HAIRLINE_WIDTH },
  previewText: { flex: 1, gap: 3 },
  previewTitle: { fontSize: FONT_SIZE.body, fontWeight: '700' },
  previewSubtitle: { fontSize: FONT_SIZE.caption, fontFamily: FONT_FAMILY.mono },
  previewTrack: { height: 3, borderRadius: 2, marginTop: SPACING.xs, overflow: 'hidden' },
  previewFill: { width: '40%', height: '100%' },
  previewButton: { paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm, borderRadius: RADIUS.pill },
  previewButtonText: { fontSize: FONT_SIZE.caption + 1, fontWeight: '800' },
});
