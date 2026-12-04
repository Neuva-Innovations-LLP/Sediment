/**
 * Tests for the core module: ids, random, labels.
 */

import { DAY_MS, HOUR_MS } from '@/core/constants';
import { createId } from '@/core/ids';
import {
  createAutoTitle,
  formatDuration,
  formatRelativeAge,
  formatTimeUntil,
  getTimeOfDayName,
  getTitleFromFileName,
} from '@/core/labels';
import { createSeededRandom } from '@/core/random';

describe('createId', () => {
  it('creates 26-character Crockford base32 ids', () => {
    expect(createId(1_700_000_000_000, createSeededRandom(1))).toMatch(/^[0-9A-HJKMNP-TV-Z]{26}$/);
  });

  it('sorts by creation time', () => {
    const earlier = createId(1_700_000_000_000, createSeededRandom(1));
    const later = createId(1_700_000_000_001, createSeededRandom(1));
    expect(earlier < later).toBe(true);
  });

  it('differs for the same millisecond with different randomness', () => {
    const random = createSeededRandom(5);
    expect(createId(1_700_000_000_000, random)).not.toBe(createId(1_700_000_000_000, random));
  });
});

describe('createSeededRandom', () => {
  it('repeats the same sequence for the same seed and stays in [0, 1)', () => {
    const first = createSeededRandom(99);
    const second = createSeededRandom(99);
    for (let index = 0; index < 100; index++) {
      const value = first();
      expect(value).toBe(second());
      expect(value).toBeGreaterThanOrEqual(0);
      expect(value).toBeLessThan(1);
    }
  });
});

describe('labels', () => {
  it('names parts of the day', () => {
    expect(getTimeOfDayName(2)).toBe('Late-night');
    expect(getTimeOfDayName(9)).toBe('Morning');
    expect(getTimeOfDayName(14)).toBe('Afternoon');
    expect(getTimeOfDayName(19)).toBe('Evening');
    expect(getTimeOfDayName(23)).toBe('Late-night');
  });

  it('builds automatic titles', () => {
    // Local time is used, so build the date from local components.
    const tuesdayEvening = new Date(2026, 11, 1, 19, 30).getTime(); // Tue 1 Dec 2026
    expect(createAutoTitle('audio', tuesdayEvening)).toBe('Evening hum · Tue');
    expect(createAutoTitle('text', tuesdayEvening)).toBe('Evening line · Tue');
  });

  it('formats relative ages', () => {
    const nowMs = 1000 * DAY_MS;
    expect(formatRelativeAge(nowMs, nowMs)).toBe('just now');
    expect(formatRelativeAge(nowMs - 2 * HOUR_MS, nowMs)).toBe('2 hours ago');
    expect(formatRelativeAge(nowMs - DAY_MS, nowMs)).toBe('1 day ago');
    expect(formatRelativeAge(nowMs - 240 * DAY_MS, nowMs)).toBe('8 months ago');
    expect(formatRelativeAge(nowMs - 800 * DAY_MS, nowMs)).toBe('2 years ago');
  });

  it('formats durations as m:ss', () => {
    expect(formatDuration(14200)).toBe('0:14');
    expect(formatDuration(75000)).toBe('1:15');
  });
});

describe('getTitleFromFileName', () => {
  it('drops the extension and falls back when empty', () => {
    expect(getTitleFromFileName('Riff idea 3.m4a')).toBe('Riff idea 3');
    expect(getTitleFromFileName('.m4a')).toBe('Imported recording');
  });
});

describe('formatTimeUntil', () => {
  it('describes the wait until an idea comes back', () => {
    const nowMs = 1000 * DAY_MS;
    expect(formatTimeUntil(nowMs + HOUR_MS, nowMs)).toBe('within a day');
    expect(formatTimeUntil(nowMs + 7 * DAY_MS, nowMs)).toBe('in 7 days');
    expect(formatTimeUntil(nowMs + 21 * DAY_MS, nowMs)).toBe('in 3 weeks');
    expect(formatTimeUntil(nowMs + 60 * DAY_MS, nowMs)).toBe('in 2 months');
    expect(formatTimeUntil(nowMs + 365 * DAY_MS, nowMs)).toBe('in 1 year');
  });
});
