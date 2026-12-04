/**
 * core/__tests__/click-track.test.ts
 *
 * The generated metronome bar has an exact length and a valid header; tap
 * tempo averages taps.
 */

import {
  buildClickTrackWav,
  buildToneWav,
  CLICK_SAMPLE_RATE,
  clampBpm,
  getNoteFrequencyHz,
  getSamplesPerBeat,
  getTapTempoBpm,
  getTempoMarking,
} from '@/core/click-track';

describe('buildClickTrackWav', () => {
  it('is exactly one bar long', () => {
    const wav = buildClickTrackWav(120, 4);
    const view = new DataView(wav.buffer);
    const dataSize = view.getUint32(40, true);
    expect(dataSize).toBe(getSamplesPerBeat(120) * 4 * 2);
    expect(getSamplesPerBeat(120)).toBe(CLICK_SAMPLE_RATE / 2);
    expect(wav.length).toBe(44 + dataSize);
  });

  it('writes a PCM WAV header', () => {
    const wav = buildClickTrackWav(90, 3);
    const text = (start: number) => String.fromCharCode(...wav.slice(start, start + 4));
    expect(text(0)).toBe('RIFF');
    expect(text(8)).toBe('WAVE');
    expect(new DataView(wav.buffer).getUint32(24, true)).toBe(CLICK_SAMPLE_RATE);
  });

  it('accents the first beat', () => {
    const wav = buildClickTrackWav(120, 4);
    const view = new DataView(wav.buffer);
    const peakAt = (startSample: number) => {
      let peak = 0;
      for (let index = 0; index < 400; index += 1) peak = Math.max(peak, Math.abs(view.getInt16(44 + (startSample + index) * 2, true)));
      return peak;
    };
    expect(peakAt(0)).toBeGreaterThan(peakAt(getSamplesPerBeat(120)));
  });
});

describe('tempo helpers', () => {
  it('clamps tempo', () => {
    expect(clampBpm(10)).toBe(30);
    expect(clampBpm(500)).toBe(300);
    expect(clampBpm(99.6)).toBe(100);
  });

  it('works out tap tempo and restarts after a long pause', () => {
    expect(getTapTempoBpm([0])).toBeNull();
    expect(getTapTempoBpm([0, 500, 1000, 1500])).toBe(120);
    expect(getTapTempoBpm([0, 500, 6000, 6600])).toBe(100);
  });
});

describe('reference tone', () => {
  it('tunes A4 to 440 Hz and C4 to about 261.6 Hz', () => {
    expect(getNoteFrequencyHz(9)).toBe(440);
    expect(getNoteFrequencyHz(0)).toBeCloseTo(261.63, 1);
    expect(getNoteFrequencyHz(9, 432)).toBe(432);
  });

  it('loops without a jump: the sample after the last one would be the first', () => {
    const wav = buildToneWav(440);
    const view = new DataView(wav.buffer);
    const sampleCount = view.getUint32(40, true) / 2;
    const first = view.getInt16(44, true);
    const last = view.getInt16(44 + (sampleCount - 1) * 2, true);
    const second = view.getInt16(46, true);
    // The step from last → first matches the normal step from first → second.
    expect(Math.abs(first - last - (second - first))).toBeLessThan(200);
  });
});

describe('getTempoMarking', () => {
  it('names tempos', () => {
    expect(getTempoMarking(50)).toBe('Largo');
    expect(getTempoMarking(90)).toBe('Andante');
    expect(getTempoMarking(120)).toBe('Allegro');
    expect(getTempoMarking(210)).toBe('Prestissimo');
  });
});
