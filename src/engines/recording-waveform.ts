/**
 * engines/recording-waveform.ts
 *
 * The waveform on the record screen, from the recorder's level readings
 * (about ten a second). Pure, so it's unit-tested.
 * - While recording, the newest readings scroll in from the right.
 * - After stopping, the whole recording is squeezed into a fixed number of
 *   bars, each showing the loudest moment in its stretch.
 */

/** Quietest level (dBFS) that still shows; anything below draws as silence. */
const METER_FLOOR_DB = -60;

/** Recorder metering (dBFS, about -160 silent … 0 loudest) as 0–1. */
export function normalizeMeterLevel(meteringDb: number | null | undefined): number {
  if (meteringDb === null || meteringDb === undefined || !Number.isFinite(meteringDb)) return 0;
  return Math.min(1, Math.max(0, (meteringDb - METER_FLOOR_DB) / -METER_FLOOR_DB));
}

/** The last `barCount` levels, padded with silence at the start so the bars fill from the right. */
export function getLiveBars(levels: readonly number[], barCount: number): number[] {
  const recent = levels.slice(-barCount);
  return [...new Array<number>(Math.max(0, barCount - recent.length)).fill(0), ...recent];
}

/**
 * All levels squeezed (or stretched) into `barCount` bars, each the loudest
 * level in its share of the recording. Empty input gives silent bars.
 */
export function summarizeLevels(levels: readonly number[], barCount: number): number[] {
  if (barCount <= 0) return [];
  if (levels.length === 0) return new Array<number>(barCount).fill(0);
  const bars: number[] = [];
  for (let barIndex = 0; barIndex < barCount; barIndex += 1) {
    const start = Math.floor((barIndex * levels.length) / barCount);
    const end = Math.max(start + 1, Math.floor(((barIndex + 1) * levels.length) / barCount));
    let loudest = 0;
    for (let index = start; index < end && index < levels.length; index += 1) loudest = Math.max(loudest, levels[index]);
    bars.push(loudest);
  }
  return bars;
}
