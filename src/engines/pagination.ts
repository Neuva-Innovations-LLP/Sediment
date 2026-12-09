/**
 * engines/pagination.ts
 *
 * Splits a long list into pages, for the Library's song list. Pages are
 * numbered from 0. Pure, no React.
 */

/** Songs shown on one page of the Library. */
export const SONGS_PER_PAGE = 25;

/** How many pages `itemCount` items fill (at least 1, so an empty list still has a page). */
export function getPageCount(itemCount: number, pageSize: number): number {
  if (pageSize <= 0) return 1;
  return Math.max(1, Math.ceil(itemCount / pageSize));
}

/** The page number moved inside 0 … last page (a list can shrink while a later page is open). */
export function clampPage(page: number, itemCount: number, pageSize: number): number {
  const lastPage = getPageCount(itemCount, pageSize) - 1;
  if (!Number.isFinite(page)) return 0;
  return Math.min(lastPage, Math.max(0, Math.floor(page)));
}

/** The items on one page, and the index of its first item in the whole list. */
export function getPageItems<T>(items: readonly T[], page: number, pageSize: number): { pageItems: T[]; firstIndex: number } {
  const safePage = clampPage(page, items.length, pageSize);
  const firstIndex = safePage * pageSize;
  return { pageItems: items.slice(firstIndex, firstIndex + pageSize), firstIndex };
}
