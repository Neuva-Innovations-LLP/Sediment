/**
 * engines/__tests__/video-sync.test.ts
 */

import { getVideoSyncTime, shouldResyncVideo } from '@/engines/video-sync';

describe('getVideoSyncTime', () => {
  it('follows the music for a video as long as the song', () => {
    expect(getVideoSyncTime(42, 180)).toBe(42);
  });

  it('repeats a shorter clip', () => {
    expect(getVideoSyncTime(25, 10)).toBe(5);
  });

  it('starts at 0 and copes with an unknown length', () => {
    expect(getVideoSyncTime(0, 10)).toBe(0);
    expect(getVideoSyncTime(12, 0)).toBe(12);
  });
});

describe('shouldResyncVideo', () => {
  it('leaves small drift alone and corrects large drift', () => {
    expect(shouldResyncVideo(41.6, 42, 180)).toBe(false);
    expect(shouldResyncVideo(30, 42, 180)).toBe(true);
  });

  it('measures around the loop', () => {
    expect(shouldResyncVideo(9.9, 0.2, 10)).toBe(false);
  });

  it('waits until the video length is known', () => {
    expect(shouldResyncVideo(0, 42, 0)).toBe(false);
  });
});
