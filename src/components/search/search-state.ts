import { isSearchCategory } from "../../lib/search-categories.ts";

const MIN_SHOWN = 24;
const MAX_SHOWN = 144;
const MAX_QUERY_LENGTH = 120;

export type SearchState = { q?: string; category?: string; shown?: number };

/** The first 120 UTF-16 units, without splitting a surrogate pair (a lone
 * half is written back to the URL as U+FFFD and then matches nothing). */
function clipQuery(value: string): string {
  const clipped = value.slice(0, MAX_QUERY_LENGTH);
  return /[\uD800-\uDBFF]$/.test(clipped) ? clipped.slice(0, -1) : clipped;
}

export function validateSearchState(search: Record<string, unknown>): SearchState {
  const query = search.q;
  const q =
    query === null || ["string", "number", "boolean"].includes(typeof query)
      ? clipQuery(String(query))
      : undefined;
  const category = isSearchCategory(search.category)
    ? String(search.category)
    : undefined;

  let shown: number | undefined;
  try {
    const parsedShown = Number(search.shown);
    if (Number.isFinite(parsedShown)) {
      shown = Math.min(MAX_SHOWN, Math.max(MIN_SHOWN, Math.floor(parsedShown)));
    }
  } catch {
    // A symbol or other non-coercible value is an invalid URL parameter.
  }

  return { q, category, shown };
}
