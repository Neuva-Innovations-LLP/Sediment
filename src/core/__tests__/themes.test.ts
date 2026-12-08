/**
 * core/__tests__/themes.test.ts
 *
 * Colour helpers, theme building and reading a stored theme choice.
 */

import { getContrastRatio, getReadableTextColor, hexToHsv, hsvToHex, normalizeHexColor } from '@/core/colors';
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
    const colors = buildThemeColors({ themeId: 'paper', accentHex: '#1A237E', coverStyle: 'layers' });
    expect(colors.accent).toBe('#1a237e');
    expect(colors.onAccent).toBe('#FFFFFF');
    expect(colors.background).toBe(THEMES.paper.colors.background);
  });

  it('falls back to the theme accent when none is set', () => {
    expect(buildThemeColors({ themeId: 'ember', accentHex: null, coverStyle: 'layers' }).accent).toBe('#FF6A2B');
  });
});

describe('parseThemePreference', () => {
  it('reads a stored choice', () => {
    expect(parseThemePreference('{"themeId":"black","accentHex":"#3FB0A3"}')).toEqual({ themeId: 'black', accentHex: '#3fb0a3', coverStyle: 'layers' });
    expect(parseThemePreference('{"themeId":"forest","accentHex":null,"coverStyle":"rings"}')).toEqual({ themeId: 'forest', accentHex: null, coverStyle: 'rings' });
  });
  it('falls back for missing, broken or unknown values', () => {
    expect(parseThemePreference(null)).toEqual({ themeId: 'ember', accentHex: null, coverStyle: 'layers' });
    expect(parseThemePreference('not json')).toEqual({ themeId: 'ember', accentHex: null, coverStyle: 'layers' });
    expect(parseThemePreference('{"themeId":"neon","accentHex":"red"}')).toEqual({ themeId: 'ember', accentHex: null, coverStyle: 'layers' });
  });
  it('compares choices by their colours', () => {
    expect(isSameThemePreference({ themeId: 'ember', accentHex: '#FFF', coverStyle: 'layers' }, { themeId: 'ember', accentHex: '#ffffff', coverStyle: 'layers' })).toBe(true);
    expect(isSameThemePreference({ themeId: 'ember', accentHex: null, coverStyle: 'layers' }, { themeId: 'paper', accentHex: null, coverStyle: 'layers' })).toBe(false);
    expect(isSameThemePreference({ themeId: 'ember', accentHex: null, coverStyle: 'layers' }, { themeId: 'ember', accentHex: null, coverStyle: 'rings' })).toBe(false);
  });
});

describe('HSV conversion', () => {
  it('converts primaries, white, black and grey', () => {
    expect(hsvToHex({ hue: 0, saturation: 1, value: 1 })).toBe('#ff0000');
    expect(hsvToHex({ hue: 120, saturation: 1, value: 1 })).toBe('#00ff00');
    expect(hsvToHex({ hue: 240, saturation: 1, value: 1 })).toBe('#0000ff');
    expect(hsvToHex({ hue: 50, saturation: 0, value: 1 })).toBe('#ffffff');
    expect(hsvToHex({ hue: 50, saturation: 1, value: 0 })).toBe('#000000');
    expect(hexToHsv('#808080')).toEqual({ hue: 0, saturation: 0, value: 128 / 255 });
  });
  it('round-trips swatch colours', () => {
    for (const swatch of ACCENT_SWATCHES) expect(hsvToHex(hexToHsv(swatch.hex))).toBe(swatch.hex);
  });
});
