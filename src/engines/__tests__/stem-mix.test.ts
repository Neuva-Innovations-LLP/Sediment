/**
 * engines/__tests__/stem-mix.test.ts
 *
 * Mute/solo rules and drift detection for the stem mixer.
 */

import { getMixDurationMs, getStemVolumes, shouldResyncStem, STEM_DRIFT_TOLERANCE_MS, type StemChannel } from '@/engines/stem-mix';

function channel(stemId: string, changes: Partial<StemChannel> = {}): StemChannel {
  return { stemId, isMuted: false, isSoloed: false, level: 1, ...changes };
}

describe('getStemVolumes', () => {
  it('plays every track at its level when nothing is muted or soloed', () => {
    const volumes = getStemVolumes([channel('vox', { level: 0.5 }), channel('drums')]);
    expect(volumes.get('vox')).toBe(0.5);
    expect(volumes.get('drums')).toBe(1);
  });

  it('silences muted tracks', () => {
    const volumes = getStemVolumes([channel('vox', { isMuted: true }), channel('drums')]);
    expect(volumes.get('vox')).toBe(0);
    expect(volumes.get('drums')).toBe(1);
  });

  it('plays only soloed tracks once any track is soloed, even if muted', () => {
    const volumes = getStemVolumes([
      channel('vox', { isSoloed: true, isMuted: true }),
      channel('bass', { isSoloed: true }),
      channel('drums'),
    ]);
    expect(volumes.get('vox')).toBe(1);
    expect(volumes.get('bass')).toBe(1);
    expect(volumes.get('drums')).toBe(0);
  });

  it('keeps levels between 0 and 1', () => {
    const volumes = getStemVolumes([channel('a', { level: 3 }), channel('b', { level: -1 })]);
    expect(volumes.get('a')).toBe(1);
    expect(volumes.get('b')).toBe(0);
  });
});

describe('shouldResyncStem', () => {
  it('ignores drift within the tolerance', () => {
    expect(shouldResyncStem(10_000, 10_000 + STEM_DRIFT_TOLERANCE_MS, 60_000)).toBe(false);
  });

  it('resyncs drift beyond the tolerance in either direction', () => {
    expect(shouldResyncStem(10_000, 10_000 + STEM_DRIFT_TOLERANCE_MS + 1, 60_000)).toBe(true);
    expect(shouldResyncStem(10_000, 9_000, 60_000)).toBe(true);
  });

  it('leaves a shorter stem alone once it has ended', () => {
    expect(shouldResyncStem(50_000, 30_000, 30_000)).toBe(false);
  });
});

describe('getMixDurationMs', () => {
  it('uses the longest known track', () => {
    expect(getMixDurationMs([1000, null, 3000])).toBe(3000);
    expect(getMixDurationMs([null])).toBeNull();
  });
});
