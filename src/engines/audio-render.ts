/**
 * engines/audio-render.ts
 *
 * Rules for "Save as new song": turning what you hear in the practice tools
 * (slower, or shifted in pitch, optionally just the A–B section) into a new
 * recording. Pure, so it's unit-tested; services/render-service.ts does the
 * decoding, the native rendering and the file work.
 *
 * - The plan matches the player exactly: same rate, and the same choice of
 *   keeping the key (speed) or not (tape-style pitch). See engines/practice.ts.
 * - The new song's key is transposed and its tempo scaled to match.
 * - Finishing touches on the rendered samples: short fades so a clip doesn't
 *   start or end with a click, and optionally evening out the volume
 *   (peak normalising to just under full scale).
 * - The result is written as a 16-bit PCM WAV, which every phone plays.
 */

import { clampTempoBpm, transposeMusicalKey } from '@/core/musical-details';
import { formatSemitones, getPracticeRate } from '@/engines/practice';

/** What was changed in the practice tools. */
export interface RenderChanges {
  /** 1, 0.75 or 0.5 (keeps the key). */
  speed: number;
  /** −3 … +3, tape-style. Wins over speed when not 0, as in the player. */
  semitones: number;
  /** Only this section, in seconds of the original; null for the whole recording. */
  section: { startSeconds: number; endSeconds: number } | null;
}

/** How to render. */
export interface RenderPlan {
  /** Playback rate for the native source. */
  rate: number;
  /** True: change speed and keep the key (time-stretch). False: tape-style. */
  keepsPitch: boolean;
  /** Where to start reading the original, in seconds. */
  offsetSeconds: number;
  /** How much of the original to read, in seconds. */
  sourceSeconds: number;
  /** Length of the new recording, in seconds. */
  outputSeconds: number;
}

/** Longest original that can be rendered (memory: about 10 MB per stereo minute while working). */
export const MAX_RENDER_SOURCE_SECONDS = 20 * 60;

/** Fade length at each end, in ms. */
export const RENDER_FADE_MS = 15;

/** Fade length when the user asks for fades on a clip, in ms. */
export const CLIP_FADE_MS = 600;

/** Peak level after evening out the volume, in dBFS. */
export const NORMALIZE_PEAK_DB = -1;

/** True if anything would change (otherwise there is nothing to save). */
export function hasRenderChanges(changes: RenderChanges): boolean {
  return changes.speed !== 1 || changes.semitones !== 0 || changes.section !== null;
}

/** The render plan for a set of changes on an original of `durationSeconds`. */
export function getRenderPlan(changes: RenderChanges, durationSeconds: number): RenderPlan {
  const { rate, keepsPitch } = getPracticeRate(changes.speed, changes.semitones);
  const startSeconds = Math.min(Math.max(changes.section?.startSeconds ?? 0, 0), durationSeconds);
  const endSeconds = Math.min(Math.max(changes.section?.endSeconds ?? durationSeconds, startSeconds), durationSeconds);
  const sourceSeconds = endSeconds - startSeconds;
  return { rate, keepsPitch, offsetSeconds: startSeconds, sourceSeconds, outputSeconds: sourceSeconds / rate };
}

/** "0:42" for a time in seconds. */
function formatClock(seconds: number): string {
  const wholeSeconds = Math.max(0, Math.round(seconds));
  return `${Math.floor(wholeSeconds / 60)}:${String(wholeSeconds % 60).padStart(2, '0')}`;
}

/** What changed, in words: "−2 semitones", "75% speed", "0:42–1:10". */
export function describeRenderChanges(changes: RenderChanges): string[] {
  const parts: string[] = [];
  if (changes.semitones !== 0) parts.push(`${formatSemitones(changes.semitones)} semitone${Math.abs(changes.semitones) === 1 ? '' : 's'}`);
  else if (changes.speed !== 1) parts.push(`${Math.round(changes.speed * 100)}% speed`);
  if (changes.section) parts.push(`${formatClock(changes.section.startSeconds)}–${formatClock(changes.section.endSeconds)}`);
  return parts;
}

/** Title of the new song: "Harbour Lights (−2 st)", "Harbour Lights (75%, 0:42–1:10)". */
export function getVersionTitle(baseTitle: string, changes: RenderChanges): string {
  const parts: string[] = [];
  if (changes.semitones !== 0) parts.push(`${formatSemitones(changes.semitones)} st`);
  else if (changes.speed !== 1) parts.push(`${Math.round(changes.speed * 100)}%`);
  if (changes.section) parts.push(`${formatClock(changes.section.startSeconds)}–${formatClock(changes.section.endSeconds)}`);
  const suffix = parts.length > 0 ? ` (${parts.join(', ')})` : ' (copy)';
  const trimmedBase = baseTitle.trim() || 'Idea';
  return `${trimmedBase.slice(0, 120 - suffix.length)}${suffix}`;
}

/** Key and tempo of the new song: transposed by the pitch shift, tempo scaled by the rate. */
export function getVersionMusicalDetails(
  musicalKey: string | null,
  tempoBpm: number | null,
  changes: RenderChanges
): { musicalKey: string | null; tempoBpm: number | null } {
  const { rate } = getPracticeRate(changes.speed, changes.semitones);
  return {
    musicalKey: transposeMusicalKey(musicalKey, changes.semitones),
    tempoBpm: tempoBpm === null ? null : clampTempoBpm(tempoBpm * rate),
  };
}

/** Fades the first and last `fadeMs` of every channel in place (equal-power curve). */
export function applyEdgeFades(channels: Float32Array[], sampleRate: number, fadeMs: number): void {
  if (channels.length === 0) return;
  const length = channels[0].length;
  const fadeLength = Math.min(Math.floor((fadeMs / 1000) * sampleRate), Math.floor(length / 2));
  for (let index = 0; index < fadeLength; index += 1) {
    const gain = Math.sin((index / fadeLength) * (Math.PI / 2));
    for (const channel of channels) {
      channel[index] *= gain;
      channel[length - 1 - index] *= gain;
    }
  }
}

/**
 * Scales every channel so the loudest sample sits at `targetPeakDb`.
 * Returns the gain applied (1 for silence, which is left alone).
 */
export function normalizePeak(channels: Float32Array[], targetPeakDb: number = NORMALIZE_PEAK_DB): number {
  let peak = 0;
  for (const channel of channels) {
    for (let index = 0; index < channel.length; index += 1) {
      const magnitude = Math.abs(channel[index]);
      if (magnitude > peak) peak = magnitude;
    }
  }
  if (peak < 1e-6) return 1;
  const gain = Math.pow(10, targetPeakDb / 20) / peak;
  for (const channel of channels) for (let index = 0; index < channel.length; index += 1) channel[index] *= gain;
  return gain;
}

/** Size of a canonical WAV header, in bytes. */
const WAV_HEADER_BYTES = 44;

/** Encodes channels (−1…1 floats, equal lengths) as a 16-bit PCM WAV file. */
export function encodeWav16(channels: Float32Array[], sampleRate: number): Uint8Array {
  const channelCount = channels.length;
  const frameCount = channelCount > 0 ? channels[0].length : 0;
  const dataBytes = frameCount * channelCount * 2;
  const bytes = new Uint8Array(WAV_HEADER_BYTES + dataBytes);
  const view = new DataView(bytes.buffer);
  const writeText = (offset: number, text: string) => {
    for (let index = 0; index < text.length; index += 1) bytes[offset + index] = text.charCodeAt(index);
  };

  writeText(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeText(8, 'WAVE');
  writeText(12, 'fmt ');
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, channelCount, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * channelCount * 2, true); // byte rate
  view.setUint16(32, channelCount * 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeText(36, 'data');
  view.setUint32(40, dataBytes, true);

  let offset = WAV_HEADER_BYTES;
  for (let frame = 0; frame < frameCount; frame += 1) {
    for (let channelIndex = 0; channelIndex < channelCount; channelIndex += 1) {
      const sample = Math.max(-1, Math.min(1, channels[channelIndex][frame]));
      view.setInt16(offset, sample < 0 ? Math.round(sample * 0x8000) : Math.round(sample * 0x7fff), true);
      offset += 2;
    }
  }
  return bytes;
}
