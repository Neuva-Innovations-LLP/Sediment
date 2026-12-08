/**
 * core/colors.ts
 *
 * Small colour helpers for the custom accent colour: checking what the user
 * typed, and picking text that stays readable on top of it. Pure.
 */

/**
 * Normalises "#abc", "abc", "#AABBCC" or "aabbcc" to "#aabbcc".
 * Returns null for anything that isn't a 3- or 6-digit hex colour.
 */
export function normalizeHexColor(input: string | null | undefined): string | null {
  if (!input) return null;
  const digits = input.trim().replace(/^#/, '').toLowerCase();
  if (/^[0-9a-f]{3}$/.test(digits)) return `#${digits.split('').map((digit) => digit + digit).join('')}`;
  if (/^[0-9a-f]{6}$/.test(digits)) return `#${digits}`;
  return null;
}

/** WCAG relative luminance (0 = black, 1 = white) of a "#rrggbb" colour. */
export function getRelativeLuminance(hexColor: string): number {
  const channels = [1, 3, 5].map((start) => parseInt(hexColor.slice(start, start + 2), 16) / 255);
  const [red, green, blue] = channels.map((channel) => (channel <= 0.03928 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4));
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** WCAG contrast ratio between two "#rrggbb" colours, 1 to 21. */
export function getContrastRatio(firstHex: string, secondHex: string): number {
  const first = getRelativeLuminance(firstHex);
  const second = getRelativeLuminance(secondHex);
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

/** Near-black or white, whichever reads better on `backgroundHex`. */
export function getReadableTextColor(backgroundHex: string, darkText = '#170A03', lightText = '#FFFFFF'): string {
  return getContrastRatio(backgroundHex, darkText) >= getContrastRatio(backgroundHex, lightText) ? darkText : lightText;
}

/** A colour as hue (0–360), saturation (0–1) and value/brightness (0–1), the model the colour picker uses. */
export interface HsvColor {
  hue: number;
  saturation: number;
  value: number;
}

/** HSV → "#rrggbb". Inputs outside their ranges are wrapped (hue) or clamped. */
export function hsvToHex({ hue, saturation, value }: HsvColor): string {
  const wrappedHue = ((hue % 360) + 360) % 360;
  const clampedSaturation = Math.min(Math.max(saturation, 0), 1);
  const clampedValue = Math.min(Math.max(value, 0), 1);
  const toChannel = (n: number) => {
    const k = (n + wrappedHue / 60) % 6;
    const channel = clampedValue - clampedValue * clampedSaturation * Math.max(0, Math.min(k, 4 - k, 1));
    return Math.round(channel * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${toChannel(5)}${toChannel(3)}${toChannel(1)}`;
}

/** "#rrggbb" → HSV. Greys get hue 0. */
export function hexToHsv(hexColor: string): HsvColor {
  const [red, green, blue] = [1, 3, 5].map((start) => parseInt(hexColor.slice(start, start + 2), 16) / 255);
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  let hue = 0;
  if (delta > 0) {
    if (max === red) hue = 60 * (((green - blue) / delta) % 6);
    else if (max === green) hue = 60 * ((blue - red) / delta + 2);
    else hue = 60 * ((red - green) / delta + 4);
  }
  return { hue: (hue + 360) % 360, saturation: max === 0 ? 0 : delta / max, value: max };
}

/**
 * Blends two colours: `amount` 0 gives `baseHex`, 1 gives `overlayHex`.
 * Used for accent-tinted surfaces (the lyrics card). Invalid input returns `baseHex`.
 */
export function mixHexColors(baseHex: string, overlayHex: string, amount: number): string {
  const base = normalizeHexColor(baseHex);
  const overlay = normalizeHexColor(overlayHex);
  if (!base || !overlay) return baseHex;
  const ratio = Math.min(Math.max(amount, 0), 1);
  const channel = (hex: string, offset: number) => parseInt(hex.slice(offset, offset + 2), 16);
  const mixed = [1, 3, 5].map((offset) => Math.round(channel(base, offset) + (channel(overlay, offset) - channel(base, offset)) * ratio));
  return `#${mixed.map((value) => value.toString(16).padStart(2, '0')).join('')}`;
}
