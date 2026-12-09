/**
 * engines/__tests__/audio-render.test.ts
 *
 * "Save as new song": the plan matches the player, titles and details follow
 * the change, and the finishing touches and WAV encoding are right.
 */

import { transposeMusicalKey } from '@/core/musical-details';
import {
  applyEdgeFades,
  describeRenderChanges,
  encodeWav16,
  getRenderPlan,
  getVersionMusicalDetails,
  getVersionTitle,
  hasRenderChanges,
  normalizePeak,
  type RenderChanges,
} from '@/engines/audio-render';

const unchanged: RenderChanges = { speed: 1, semitones: 0, section: null };

describe('getRenderPlan', () => {
  it('slows down and keeps the key at a lower speed', () => {
    expect(getRenderPlan({ ...unchanged, speed: 0.75 }, 120)).toEqual({ rate: 0.75, keepsPitch: true, offsetSeconds: 0, sourceSeconds: 120, outputSeconds: 160 });
  });

  it('shifts pitch tape-style, so the song gets shorter as it goes up', () => {
    const plan = getRenderPlan({ ...unchanged, semitones: 12 }, 100);
    expect(plan.rate).toBeCloseTo(2);
    expect(plan.keepsPitch).toBe(false);
    expect(plan.outputSeconds).toBeCloseTo(50);
  });

  it('renders only the section, clamped to the recording', () => {
    const plan = getRenderPlan({ ...unchanged, section: { startSeconds: 30, endSeconds: 500 } }, 90);
    expect(plan.offsetSeconds).toBe(30);
    expect(plan.sourceSeconds).toBe(60);
    expect(plan.outputSeconds).toBe(60);
  });

  it('knows when nothing changed', () => {
    expect(hasRenderChanges(unchanged)).toBe(false);
    expect(hasRenderChanges({ ...unchanged, section: { startSeconds: 1, endSeconds: 2 } })).toBe(true);
  });
});

describe('the new song', () => {
  it('is titled after the change', () => {
    expect(getVersionTitle('Harbour Lights', { ...unchanged, semitones: -2 })).toBe('Harbour Lights (−2 st)');
    expect(getVersionTitle('Harbour Lights', { speed: 0.75, semitones: 0, section: { startSeconds: 42, endSeconds: 70 } })).toBe(
      'Harbour Lights (75%, 0:42–1:10)'
    );
    expect(getVersionTitle('  ', unchanged)).toBe('Idea (copy)');
    expect(getVersionTitle('x'.repeat(300), { ...unchanged, semitones: 1 }).length).toBe(120);
  });

  it('describes the change in words', () => {
    expect(describeRenderChanges({ ...unchanged, semitones: 1 })).toEqual(['+1 semitone']);
    expect(describeRenderChanges({ speed: 0.5, semitones: 0, section: { startSeconds: 5, endSeconds: 65 } })).toEqual(['50% speed', '0:05–1:05']);
  });

  it('transposes the key and scales the tempo', () => {
    expect(transposeMusicalKey('A minor', 2)).toBe('B minor');
    expect(transposeMusicalKey('C major', -1)).toBe('B major');
    expect(transposeMusicalKey('not a key', 3)).toBe('not a key');
    expect(getVersionMusicalDetails('E major', 100, { ...unchanged, semitones: 12 })).toEqual({ musicalKey: 'E major', tempoBpm: 200 });
    expect(getVersionMusicalDetails('E major', 120, { ...unchanged, speed: 0.5 })).toEqual({ musicalKey: 'E major', tempoBpm: 60 });
    expect(getVersionMusicalDetails(null, null, { ...unchanged, semitones: 2 })).toEqual({ musicalKey: null, tempoBpm: null });
  });
});

describe('finishing', () => {
  it('fades both ends to silence and leaves the middle alone', () => {
    const channel = new Float32Array(1000).fill(1);
    applyEdgeFades([channel], 1000, 100);
    expect(channel[0]).toBe(0);
    expect(channel[999]).toBe(0);
    expect(channel[50]).toBeGreaterThan(0);
    expect(channel[50]).toBeLessThan(1);
    expect(channel[500]).toBe(1);
  });

  it('normalises the peak and leaves silence alone', () => {
    const left = Float32Array.from([0.1, -0.25, 0.2]);
    const right = Float32Array.from([0.05, 0.1, -0.1]);
    const gain = normalizePeak([left, right], 0);
    expect(gain).toBeCloseTo(4);
    expect(left[1]).toBeCloseTo(-1);
    expect(normalizePeak([new Float32Array(4)])).toBe(1);
  });

  it('writes a valid 16-bit WAV', () => {
    const bytes = encodeWav16([Float32Array.from([0, 1, -1]), Float32Array.from([0.5, 0, 2])], 44100);
    const view = new DataView(bytes.buffer);
    const text = (offset: number) => String.fromCharCode(...bytes.slice(offset, offset + 4));
    expect(text(0)).toBe('RIFF');
    expect(text(8)).toBe('WAVE');
    expect(view.getUint16(22, true)).toBe(2);
    expect(view.getUint32(24, true)).toBe(44100);
    expect(view.getUint32(40, true)).toBe(12);
    expect(bytes.length).toBe(56);
    // Interleaved: L0 R0 L1 R1 L2 R2, clipped to the 16-bit range.
    expect([0, 1, 2, 3, 4, 5].map((index) => view.getInt16(44 + index * 2, true))).toEqual([0, 16384, 32767, 0, -32768, 32767]);
  });
});
