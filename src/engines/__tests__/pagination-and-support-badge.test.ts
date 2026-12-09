import { clampPage, getPageCount, getPageItems } from '@/engines/pagination';
import { shouldShowSupportBadge, SUPPORT_BADGE_FIRST_DELAY_MS, SUPPORT_BADGE_QUIET_MS } from '@/engines/support-badge';

describe('pagination', () => {
  it('counts pages, with at least one', () => {
    expect(getPageCount(0, 25)).toBe(1);
    expect(getPageCount(25, 25)).toBe(1);
    expect(getPageCount(26, 25)).toBe(2);
  });

  it('keeps the page inside the list', () => {
    expect(clampPage(5, 30, 25)).toBe(1);
    expect(clampPage(-2, 30, 25)).toBe(0);
    expect(clampPage(Number.NaN, 30, 25)).toBe(0);
  });

  it('returns a page and where it starts', () => {
    const items = Array.from({ length: 30 }, (_, index) => index);
    expect(getPageItems(items, 1, 25)).toEqual({ pageItems: [25, 26, 27, 28, 29], firstIndex: 25 });
    expect(getPageItems(items, 9, 25).firstIndex).toBe(25);
  });
});

describe('shouldShowSupportBadge', () => {
  const start = 1_000_000_000_000;

  it('waits for the first day', () => {
    expect(shouldShowSupportBadge('library', start + 1000, start, null)).toBe(false);
    expect(shouldShowSupportBadge('library', start + SUPPORT_BADGE_FIRST_DELAY_MS, start, null)).toBe(true);
  });

  it('stays quiet for the place’s gap after being hidden', () => {
    const hiddenAt = start + SUPPORT_BADGE_FIRST_DELAY_MS * 3;
    expect(shouldShowSupportBadge('tools', hiddenAt + 1000, start, hiddenAt)).toBe(false);
    expect(shouldShowSupportBadge('tools', hiddenAt + SUPPORT_BADGE_QUIET_MS.tools, start, hiddenAt)).toBe(true);
  });

  it('does not show when the hidden time is in the future', () => {
    expect(shouldShowSupportBadge('player', start + SUPPORT_BADGE_FIRST_DELAY_MS * 2, start, start + SUPPORT_BADGE_FIRST_DELAY_MS * 50)).toBe(false);
  });
});
