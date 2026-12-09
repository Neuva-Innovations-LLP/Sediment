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
 *
 * A second style, "rings" (getRingsCoverDesign), uses the same colour rules
 * but draws concentric rings around an off-centre point, like the ripples a
 * drop leaves on water: more, tighter rings for faster songs, light at the
 * centre, darker outwards, with one ring in the accent colour.
 *
 * Two more styles leave the sediment idea for something graphic, with the
 * same key colours and tempo rules: "bars" (getBarsCoverDesign), a waveform
 * of rounded bars on a dark ground, and "blocks" (getBlocksCoverDesign), a
 * grid of tiles with quarter discs, half discs, discs and triangles like a
 * geometric poster.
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

/** Hue, saturation and lightness shift shared by both styles. */
interface CoverPalette {
  baseHue: number;
  saturation: number;
  /** Minor keys sit darker. */
  lightnessShift: number;
}

/** The palette for a key. Uses the random source only when there is no key (to pick an earth hue). */
function getCoverPalette(musicalKey: string | null | undefined, nextRandom: () => number): CoverPalette {
  const fifthsIndex = getCircleOfFifthsIndex(musicalKey);
  const isMinor = parseMusicalKey(musicalKey ?? null)?.keyQuality === 'minor';
  // C sits at 20° (the brand's warm clay); each fifth turns the hue by 30°.
  const baseHue = fifthsIndex !== null ? 20 + fifthsIndex * 30 : EARTH_HUES[Math.floor(nextRandom() * EARTH_HUES.length)];
  const saturation = fifthsIndex !== null ? (isMinor ? 34 : 44) : 22;
  return { baseHue, saturation, lightnessShift: isMinor ? -9 : 0 };
}

/** The cover for an idea, playlist or station. Same input → same cover. */
export function getCoverDesign({ seed, musicalKey, tempoBpm }: CoverInput): CoverDesign {
  const nextRandom = createSeededSource(seed);
  const layerCount = getLayerCount(tempoBpm);
  const { baseHue, saturation, lightnessShift } = getCoverPalette(musicalKey, nextRandom);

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

/** One filled ring (a circle; smaller rings are drawn over larger ones). */
export interface CoverRing {
  radius: number;
  color: string;
}

/** Everything needed to draw a "rings" cover on a 100 × 100 canvas. */
export interface RingsCoverDesign {
  backgroundColor: string;
  centerX: number;
  centerY: number;
  /** Largest first. */
  rings: CoverRing[];
  /** Radius and width of the accent ring. */
  accentRadius: number;
  accentStrokeWidth: number;
}

/** The "rings" cover. Same input → same cover; ring count follows the tempo like layers do. */
export function getRingsCoverDesign({ seed, musicalKey, tempoBpm }: CoverInput): RingsCoverDesign {
  const nextRandom = createSeededSource(`rings:${seed}`);
  const { baseHue, saturation, lightnessShift } = getCoverPalette(musicalKey, nextRandom);
  const ringCount = getLayerCount(tempoBpm) + 2;

  // The drop lands off-centre, so the rings run off two edges.
  const centerX = 28 + nextRandom() * 44;
  const centerY = 30 + nextRandom() * 40;
  // Far enough to cover the farthest corner.
  const outerRadius = Math.hypot(Math.max(centerX, 100 - centerX), Math.max(centerY, 100 - centerY));

  // Faster songs: rings closer to even spacing. Slow songs: freer, wider gaps.
  const tempoFactor = tempoBpm ? Math.min(Math.max((tempoBpm - 60) / 120, 0), 1) : 0.35;
  const jitter = 0.5 * (1 - tempoFactor) + 0.15;
  const widths = Array.from({ length: ringCount }, () => 1 - jitter / 2 + nextRandom() * jitter);
  const totalWidth = widths.reduce((sum, width) => sum + width, 0);

  const rings: CoverRing[] = [];
  let radius = outerRadius;
  for (let ringIndex = 0; ringIndex < ringCount; ringIndex += 1) {
    // Outer rings dark, the centre light.
    const depth = 1 - ringIndex / Math.max(1, ringCount - 1);
    const hue = baseHue + (ringIndex % 2 === 0 ? -1 : 1) * (5 + nextRandom() * 7);
    rings.push({ radius, color: hslToHex(hue, saturation + depth * 6, 70 - depth * 50 + lightnessShift) });
    radius -= (outerRadius * 0.92 * widths[ringIndex]) / totalWidth;
  }

  // The accent ring sits on a boundary in the middle of the set.
  const accentIndex = 1 + Math.floor(nextRandom() * Math.max(1, ringCount - 2));
  return {
    backgroundColor: hslToHex(baseHue, saturation * 0.6, 18 + lightnessShift / 2),
    centerX,
    centerY,
    rings,
    accentRadius: rings[accentIndex]?.radius ?? rings[0].radius / 2,
    accentStrokeWidth: 1.4,
  };
}

/** A shape on a 100 × 100 canvas, for the "bars" and "blocks" styles. */
export type CoverShape =
  | { kind: 'rect'; x: number; y: number; width: number; height: number; cornerRadius: number; color: string }
  | { kind: 'circle'; cx: number; cy: number; r: number; color: string }
  | { kind: 'path'; d: string; color: string };

/** A cover drawn as plain shapes. The shape at `accentIndex` is filled with the app's accent colour. */
export interface ShapesCoverDesign {
  backgroundColor: string;
  shapes: CoverShape[];
  accentIndex: number;
}

/**
 * The "bars" cover: a waveform of rounded bars across a dark ground, like a
 * recording seen from above. Faster songs get more, thinner, busier bars;
 * slow songs fewer, broader ones that swell and fall smoothly. The bars run
 * from the key's hue in the lows to lighter tints in the highs, and the
 * tallest bar is drawn in the accent colour.
 */
export function getBarsCoverDesign({ seed, musicalKey, tempoBpm }: CoverInput): ShapesCoverDesign {
  const nextRandom = createSeededSource(`bars:${seed}`);
  const { baseHue, saturation, lightnessShift } = getCoverPalette(musicalKey, nextRandom);
  const tempoFactor = tempoBpm ? Math.min(Math.max((tempoBpm - 60) / 120, 0), 1) : 0.35;
  const barCount = Math.round(11 + tempoFactor * 12);
  const margin = 10;
  const slot = (100 - margin * 2) / barCount;
  const barWidth = slot * 0.62;
  const centerY = 46 + nextRandom() * 8;
  // A slow swell across the cover, roughened more for faster songs.
  const swellCycles = 0.6 + nextRandom() * 0.9;
  const swellPhase = nextRandom() * Math.PI * 2;
  const roughness = 0.25 + tempoFactor * 0.55;

  const shapes: CoverShape[] = [];
  let tallestIndex = 0;
  let tallestHeight = 0;
  for (let barIndex = 0; barIndex < barCount; barIndex += 1) {
    const position = barIndex / Math.max(1, barCount - 1);
    const swell = 0.55 + 0.45 * Math.sin(2 * Math.PI * swellCycles * position + swellPhase);
    const height = Math.max(4, (1 - roughness + roughness * nextRandom()) * swell * 70);
    if (height > tallestHeight) {
      tallestHeight = height;
      tallestIndex = barIndex;
    }
    shapes.push({
      kind: 'rect',
      x: margin + barIndex * slot + (slot - barWidth) / 2,
      y: centerY - height / 2,
      width: barWidth,
      height,
      cornerRadius: barWidth / 2,
      color: hslToHex(baseHue + position * 24 - 12, saturation + 10, 46 + position * 26 + lightnessShift),
    });
  }
  return { backgroundColor: hslToHex(baseHue, saturation * 0.5, 13 + lightnessShift / 3), shapes, accentIndex: tallestIndex };
}

/** Path of a quarter disc of radius `size` with its corner at (x, y), opening towards (dx, dy) (each ±1). */
function quarterDiscPath(x: number, y: number, size: number, dx: number, dy: number): string {
  const sweep = dx * dy > 0 ? 1 : 0;
  return `M ${round(x)} ${round(y)} L ${round(x + dx * size)} ${round(y)} A ${round(size)} ${round(size)} 0 0 ${sweep} ${round(x)} ${round(y + dy * size)} Z`;
}

/**
 * The "blocks" cover: a grid of tiles in the key's colours, each holding a
 * simple shape (a quarter disc in one corner, a half disc on one side, a full
 * disc or a triangle), like a geometric poster. Slow songs get a 3 × 3 grid
 * of big, calm shapes; faster songs a 4 × 4 grid. One shape is filled with the
 * accent colour.
 */
export function getBlocksCoverDesign({ seed, musicalKey, tempoBpm }: CoverInput): ShapesCoverDesign {
  const nextRandom = createSeededSource(`blocks:${seed}`);
  const { baseHue, saturation, lightnessShift } = getCoverPalette(musicalKey, nextRandom);
  const gridSize = tempoBpm !== null && tempoBpm !== undefined && tempoBpm >= 110 ? 4 : 3;
  const cell = 100 / gridSize;
  // Four tones of the key: light, mid, deep and a complementary hint.
  const tones = [
    hslToHex(baseHue, saturation * 0.7, 82 + lightnessShift / 2),
    hslToHex(baseHue + 8, saturation + 8, 58 + lightnessShift),
    hslToHex(baseHue - 10, saturation + 4, 30 + lightnessShift),
    hslToHex(baseHue + 180, saturation * 0.6, 62 + lightnessShift / 2),
  ];
  const pickTone = (avoid: string) => {
    let tone = tones[Math.floor(nextRandom() * tones.length)];
    if (tone === avoid) tone = tones[(tones.indexOf(tone) + 1) % tones.length];
    return tone;
  };

  const shapes: CoverShape[] = [];
  const figureIndexes: number[] = [];
  for (let row = 0; row < gridSize; row += 1) {
    for (let column = 0; column < gridSize; column += 1) {
      const x = column * cell;
      const y = row * cell;
      const tileColor = pickTone('');
      shapes.push({ kind: 'rect', x, y, width: cell + 0.3, height: cell + 0.3, cornerRadius: 0, color: tileColor });
      const figureColor = pickTone(tileColor);
      const figure = Math.floor(nextRandom() * 5);
      const corner = Math.floor(nextRandom() * 4);
      const dx = corner % 2 === 0 ? 1 : -1;
      const dy = corner < 2 ? 1 : -1;
      const cornerX = dx > 0 ? x : x + cell;
      const cornerY = dy > 0 ? y : y + cell;
      if (figure === 0 || figure === 1) {
        shapes.push({ kind: 'path', d: quarterDiscPath(cornerX, cornerY, cell, dx, dy), color: figureColor });
      } else if (figure === 2) {
        shapes.push({ kind: 'circle', cx: x + cell / 2, cy: y + cell / 2, r: cell * 0.38, color: figureColor });
      } else if (figure === 3) {
        // Half disc standing on one side of the tile.
        const isVertical = corner % 2 === 0;
        const d = isVertical
          ? `M ${round(x)} ${round(y + cell)} A ${round(cell / 2)} ${round(cell / 2)} 0 0 1 ${round(x + cell)} ${round(y + cell)} Z`
          : `M ${round(x)} ${round(y)} A ${round(cell / 2)} ${round(cell / 2)} 0 0 1 ${round(x)} ${round(y + cell)} Z`;
        shapes.push({ kind: 'path', d, color: figureColor });
      } else {
        shapes.push({ kind: 'path', d: `M ${round(cornerX)} ${round(cornerY)} L ${round(cornerX + dx * cell)} ${round(cornerY)} L ${round(cornerX)} ${round(cornerY + dy * cell)} Z`, color: figureColor });
      }
      figureIndexes.push(shapes.length - 1);
    }
  }
  return { backgroundColor: tones[0], shapes, accentIndex: figureIndexes[Math.floor(nextRandom() * figureIndexes.length)] };
}
