/**
 * core/__tests__/themes.test.ts
 *
 * Colour helpers, theme building and reading a stored theme choice.
 */

import { getContrastRatio, getReadableTextColor, normalizeHexColor } from '@/core/colors';
import { ACCENT_SWATCHES, buildThemeColors, isSameThemePreference, parseThemePreference, THEME_IDS, THEMES } from '@/core/themes';

describe('normalizeHexColor', () => {
  it('accepts 3 and 6 digits, with or without #', () => {
    expect(normalizeHexColor('#ABC')).toBe('#aabbcc');
    expect(normalizeHexColor('ff6a2b')).toBe('#ff6a2b');
    expect(normalizeHexColor(' #FF6A2B ')).toBe('#ff6a2b');
  });
  it('rejects anything else', () => {
    expect(normalizeHexColor('#ff6a2')).toBeNull();
    expect(normalizeHexColor('orange')).toBeNull();
    expect(normalizeHexColor('')).toBeNull();
    expect(normalizeHexColor(null)).toBeNull();
  });
});

describe('readable text on the accent', () => {
  it('uses dark text on light accents and white on dark ones', () => {
    expect(getReadableTextColor('#f2a93b')).toBe('#170A03');
    expect(getReadableTextColor('#1a237e')).toBe('#FFFFFF');
  });
  it('keeps every offered swatch readable (contrast at least 4.5)', () => {
    for (const swatch of ACCENT_SWATCHES) {
      expect(getContrastRatio(swatch.hex, getReadableTextColor(swatch.hex))).toBeGreaterThanOrEqual(4.5);
    }
  });
});

describe('themes', () => {
  it('keeps body text readable on every theme background', () => {
    for (const themeId of THEME_IDS) {
      const { colors } = THEMES[themeId];
      expect(getContrastRatio(colors.textPrimary, colors.background)).toBeGreaterThanOrEqual(7);
      expect(getContrastRatio(colors.textSecondary, colors.background)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('applies a custom accent and recomputes the text on it', () => {
    const colors = buildThemeColors({ themeId: 'paper', accentHex: '#1A237E' });
    expect(colors.accent).toBe('#1a237e');
    expect(colors.onAccent).toBe('#FFFFFF');
    expect(colors.background).toBe(THEMES.paper.colors.background);
  });

  it('falls back to the theme accent when none is set', () => {
    expect(buildThemeColors({ themeId: 'ember', accentHex: null }).accent).toBe('#FF6A2B');
  });
});

describe('parseThemePreference', () => {
  it('reads a stored choice', () => {
    expect(parseThemePreference('{"themeId":"black","accentHex":"#3FB0A3"}')).toEqual({ themeId: 'black', accentHex: '#3fb0a3' });
  });
  it('falls back for missing, broken or unknown values', () => {
    expect(parseThemePreference(null)).toEqual({ themeId: 'ember', accentHex: null });
    expect(parseThemePreference('not json')).toEqual({ themeId: 'ember', accentHex: null });
    expect(parseThemePreference('{"themeId":"neon","accentHex":"red"}')).toEqual({ themeId: 'ember', accentHex: null });
  });
  it('compares choices by their colours', () => {
    expect(isSameThemePreference({ themeId: 'ember', accentHex: '#FFF' }, { themeId: 'ember', accentHex: '#ffffff' })).toBe(true);
    expect(isSameThemePreference({ themeId: 'ember', accentHex: null }, { themeId: 'paper', accentHex: null })).toBe(false);
  });
});
