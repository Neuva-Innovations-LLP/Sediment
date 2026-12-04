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
