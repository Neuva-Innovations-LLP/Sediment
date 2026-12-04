/**
 * core/cover-art.ts
 *
 * Works out the generated cover for an idea or playlist: a stack of
 * horizontal bands, like layers of sediment. The same id always gives the
 * same cover, so covers are recognisable without storing any image.
 * Pure, so it's unit-tested.
 */

/** One band of a cover, top to bottom. */
export interface CoverBand {
  /** Share of the cover's height, 0 to 1. All bands add up to 1. */
  heightRatio: number;
  /** Index into the cover palette. */
  colorIndex: number;
}

/** 32-bit FNV-1a hash of a string. */
export function hashString(text: string): number {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

/**
 * The bands for a seed: 3 to 5 bands, thicker towards the bottom (like real
 * strata), with no two neighbours the same colour.
 */
export function getCoverBands(seed: string, paletteSize: number): CoverBand[] {
  let state = hashString(seed) || 1;
  const nextRandom = () => {
    // xorshift32: small, fast, deterministic.
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 0x100000000;
  };

  const bandCount = 3 + Math.floor(nextRandom() * 3);
  const weights: number[] = [];
  for (let bandIndex = 0; bandIndex < bandCount; bandIndex += 1) {
    weights.push(0.6 + nextRandom() + bandIndex * 0.35);
  }
  const totalWeight = weights.reduce((sum, weight) => sum + weight, 0);

  const bands: CoverBand[] = [];
  let previousColor = -1;
  for (const weight of weights) {
    let colorIndex = Math.floor(nextRandom() * paletteSize);
    if (colorIndex === previousColor) colorIndex = (colorIndex + 1) % paletteSize;
    previousColor = colorIndex;
    bands.push({ heightRatio: weight / totalWeight, colorIndex });
  }
  return bands;
}
