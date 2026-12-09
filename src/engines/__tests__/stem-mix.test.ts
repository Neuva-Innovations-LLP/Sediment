/**
 * engines/__tests__/stem-mix.test.ts
 *
 * Mute/solo rules and drift detection for the stem mixer.
 */

import {
  estimatePositionSeconds,
  getMixDurationMs,
  getStemButtonLabel,
  getStemVolumes,
  isStemAudible,
  shouldResyncStem,
  splitStemsForSides,
  STEM_DRIFT_TOLERANCE_MS,
  toggleStemInMix,
  type StemChannel,
} from '@/engines/stem-mix';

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

describe('stems in the music player', () => {
  const stemIds = ['vox', 'inst', 'drums'];

  it('switches to stems with the tapped one off, then toggles', () => {
    const first = toggleStemInMix(null, 'T1', stemIds, 'vox');
    expect(first).toEqual({ trackId: 'T1', enabledStemIds: ['inst', 'drums'] });
    const second = toggleStemInMix(first, 'T1', stemIds, 'drums');
    expect(second.enabledStemIds).toEqual(['inst']);
    const third = toggleStemInMix(second, 'T1', stemIds, 'vox');
    expect(third.enabledStemIds).toEqual(['vox', 'inst']);
  });

  it('starts again for another track', () => {
    const mix = toggleStemInMix(null, 'T1', stemIds, 'vox');
    expect(toggleStemInMix(mix, 'T2', stemIds, 'inst').enabledStemIds).toEqual(['vox', 'drums']);
  });

  it('hears every stem in the mixed file', () => {
    expect(isStemAudible(null, 'T1', 'vox')).toBe(true);
    const mix = { trackId: 'T1', enabledStemIds: ['inst'] };
    expect(isStemAudible(mix, 'T1', 'vox')).toBe(false);
    expect(isStemAudible(mix, 'T1', 'inst')).toBe(true);
    expect(isStemAudible(mix, 'T2', 'vox')).toBe(true);
  });

  it('makes short button labels', () => {
    expect(getStemButtonLabel('Lead vocals', 0)).toBe('Lead');
    expect(getStemButtonLabel('Instrumental', 1)).toBe('Instr');
    expect(getStemButtonLabel(null, 2)).toBe('S3');
    expect(getStemButtonLabel('  ', 0)).toBe('S1');
  });

  it('splits stems between the sides', () => {
    expect(splitStemsForSides([1, 2, 3])).toEqual({ left: [1, 2], right: [3] });
    expect(splitStemsForSides([1, 2])).toEqual({ left: [1], right: [2] });
  });

  it('estimates the position between reports', () => {
    expect(estimatePositionSeconds(10, 1000, 1500, true, 1)).toBeCloseTo(10.5);
    expect(estimatePositionSeconds(10, 1000, 1500, true, 2)).toBeCloseTo(11);
    expect(estimatePositionSeconds(10, 1000, 1500, false, 1)).toBe(10);
  });
});
