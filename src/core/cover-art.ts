/**
 * core/cover-art.ts
 *
 * Works out the generated cover for an idea, playlist or station: layers of
 * sediment with gently waved boundaries, drawn as SVG paths on a 100 × 100
 * canvas. Pure, so it's unit-tested; ui/components/cover-art.tsx draws it.
 *
 * The cover follows the music:
 * - Key sets the colours. Keys are placed round the circle of fifths, so
 *   neighbouring keys get neighbouring hues, and a minor key shares the hue of
 *   its relative major (A minor with C major) but sits darker.
 * - Tempo sets the layers: slow songs have a few broad, calm layers; fast
 *   songs have more, thinner and more rippled ones.
 * - The id varies thickness and wave phase, so two songs in the same key and
 *   tempo still look different, and the same song always looks the same.
 * - One thin line of the app's accent colour runs through every cover: the
 *   brand mark.
 * Ideas with no key are drawn in muted earth tones.
 */

import { parseMusicalKey, KEY_ROOTS } from './musical-details';

/** One filled layer, painted top to bottom (later layers cover earlier ones). */
export interface CoverLayer {
  color: string;
  /** SVG path data in a 0–100 viewBox. */
  path: string;
}

/** Everything needed to draw a cover. */
export interface CoverDesign {
  /** Fills the canvas behind the layers (the sky above the top layer). */
  backgroundColor: string;
  layers: CoverLayer[];
  /** The thin accent line (drawn in the app's accent colour): path data and stroke width, in viewBox units. */
  accentPath: string;
  accentStrokeWidth: number;
}

/** Inputs for a cover. Key and tempo are optional. */
export interface CoverInput {
  seed: string;
  musicalKey?: string | null;
  tempoBpm?: number | null;
}

/** Earth hues (degrees) for covers without a key: clay, rust, sand, moss, slate. */
const EARTH_HUES = [24, 14, 36, 95, 210] as const;

/** Points sampled along each boundary. More = smoother waves, longer paths. */
const BOUNDARY_SAMPLE_COUNT = 9;

/** 32-bit FNV-1a hash of a string. */
export function hashString(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/** A deterministic random source (xorshift32) seeded from a string. */
function createSeededSource(seed: string): () => number {
  let state = hashString(seed) || 1;
  return () => {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 0x100000000;
  };
}

/** HSL (degrees, 0–100, 0–100) to "#rrggbb". */
export function hslToHex(hueDegrees: number, saturationPercent: number, lightnessPercent: number): string {
  const hueTwelfths = ((((hueDegrees % 360) + 360) % 360) / 360) * 12;
  const saturation = Math.min(Math.max(saturationPercent, 0), 100) / 100;
  const lightness = Math.min(Math.max(lightnessPercent, 0), 100) / 100;
  const chroma = saturation * Math.min(lightness, 1 - lightness);
  // Standard formula: channel(n) = L − C · max(−1, min(k − 3, 9 − k, 1)), k = (n + H/30) mod 12.
  const toChannel = (n: number) => {
    const k = (n + hueTwelfths) % 12;
    const channel = lightness - chroma * Math.max(-1, Math.min(k - 3, 9 - k, 1));
    return Math.round(channel * 255)
      .toString(16)
      .padStart(2, '0');
  };
  return `#${toChannel(0)}${toChannel(8)}${toChannel(4)}`;
}

/**
 * Position of a key on the circle of fifths (C = 0, G = 1 … F = 11), using the
 * relative major for minor keys. Null when the key isn't set or recognised.
 */
export function getCircleOfFifthsIndex(musicalKey: string | null | undefined): number | null {
  const parsedKey = parseMusicalKey(musicalKey ?? null);
  if (!parsedKey) return null;
  const semitone = KEY_ROOTS.indexOf(parsedKey.keyRoot);
  // A minor key's relative major is three semitones up.
  const majorSemitone = parsedKey.keyQuality === 'minor' ? (semitone + 3) % 12 : semitone;
  // Each fifth is 7 semitones; 7 is its own inverse mod 12.
  return (majorSemitone * 7) % 12;
}

/** Number of layers for a tempo: calm songs get fewer, broader layers. */
export function getLayerCount(tempoBpm: number | null | undefined): number {
  if (tempoBpm === null || tempoBpm === undefined) return 4;
  if (tempoBpm < 80) return 3;
  if (tempoBpm < 110) return 4;
  if (tempoBpm < 140) return 5;
  return 6;
}

/** Rounds to one decimal for compact path strings. */
function round(value: number): string {
  return String(Math.round(value * 10) / 10);
}

/** y-values of one wavy boundary, sampled evenly from x = 0 to 100. */
function sampleBoundary(baseY: number, amplitude: number, cycles: number, phase: number): number[] {
  const samples: number[] = [];
  for (let sampleIndex = 0; sampleIndex < BOUNDARY_SAMPLE_COUNT; sampleIndex += 1) {
    const x = sampleIndex / (BOUNDARY_SAMPLE_COUNT - 1);
    samples.push(baseY + amplitude * Math.sin(2 * Math.PI * cycles * x + phase));
  }
  return samples;
}

/** A smooth curve through boundary samples (quadratic segments between midpoints). */
function buildCurve(samples: number[]): string {
  const step = 100 / (samples.length - 1);
  let path = `${round(0)} ${round(samples[0])}`;
  for (let index = 1; index < samples.length - 1; index += 1) {
    const midX = (index + 0.5) * step;
    const midY = (samples[index] + samples[index + 1]) / 2;
    path += ` Q ${round(index * step)} ${round(samples[index])} ${round(midX)} ${round(midY)}`;
  }
  path += ` L 100 ${round(samples[samples.length - 1])}`;
  return path;
}

/** The cover for an idea, playlist or station. Same input → same cover. */
export function getCoverDesign({ seed, musicalKey, tempoBpm }: CoverInput): CoverDesign {
  const nextRandom = createSeededSource(seed);
  const fifthsIndex = getCircleOfFifthsIndex(musicalKey);
  const isMinor = parseMusicalKey(musicalKey ?? null)?.keyQuality === 'minor';
  const layerCount = getLayerCount(tempoBpm);

  // C sits at 20° (the brand's warm clay); each fifth turns the hue by 30°.
  const baseHue = fifthsIndex !== null ? 20 + fifthsIndex * 30 : EARTH_HUES[Math.floor(nextRandom() * EARTH_HUES.length)];
  const saturation = fifthsIndex !== null ? (isMinor ? 34 : 44) : 22;
  const lightnessShift = isMinor ? -9 : 0;

  // Faster songs ripple more: 1 to 2.5 waves across, 1.5 to 5 units high.
  const tempoFactor = tempoBpm ? Math.min(Math.max((tempoBpm - 60) / 120, 0), 1) : 0.35;
  const cycles = 1 + tempoFactor * 1.5;
  const amplitude = 1.5 + tempoFactor * 3.5;

  // Layer tops: the first starts a quarter of the way down, the rest share the space below, thicker towards the bottom.
  const weights = Array.from({ length: layerCount }, (_, layerIndex) => 0.7 + nextRandom() * 0.6 + layerIndex * 0.25);
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);
  const topY = 18 + nextRandom() * 14;
  const layers: CoverLayer[] = [];
  const boundaries: number[][] = [];
  let cumulativeY = topY;
  for (let layerIndex = 0; layerIndex < layerCount; layerIndex += 1) {
    const boundary = sampleBoundary(cumulativeY, amplitude * (0.6 + nextRandom() * 0.6), cycles, nextRandom() * Math.PI * 2);
    boundaries.push(boundary);
    // Deeper layers are darker, with a small hue drift so the stack doesn't look flat.
    const depth = layerIndex / Math.max(1, layerCount - 1);
    const hue = baseHue + (layerIndex % 2 === 0 ? -1 : 1) * (6 + nextRandom() * 8);
    const lightness = 64 - depth * 48 + lightnessShift;
    layers.push({ color: hslToHex(hue, saturation + depth * 6, lightness), path: `M ${buildCurve(boundary)} L 100 100 L 0 100 Z` });
    cumulativeY += ((100 - topY) * weights[layerIndex]) / totalWeight;
  }

  // The accent line runs along one boundary in the middle of the stack.
  const accentBoundary = boundaries[1 + Math.floor(nextRandom() * Math.max(1, layerCount - 2))] ?? boundaries[0];
  return {
    backgroundColor: hslToHex(baseHue, saturation * 0.6, 80 + lightnessShift / 2),
    layers,
    accentPath: `M ${buildCurve(accentBoundary)}`,
    accentStrokeWidth: 1.6,
  };
}
