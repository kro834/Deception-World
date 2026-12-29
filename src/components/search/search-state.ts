import { isSearchCategory } from "../../lib/search-categories.ts";

const MIN_SHOWN = 24;
const MAX_SHOWN = 144;
const MAX_QUERY_LENGTH = 120;

export type SearchState = { q?: string; category?: string; shown?: number };

/** Drop a pair cut by the 120-unit limit. JSON in URLs and saved history
 * can also contain lone halves that throw in encodeURIComponent. With the
 * Unicode flag, the second pattern leaves complete pairs intact. */
export function clipSearchQuery(value: string): string {
  return value
    .slice(0, MAX_QUERY_LENGTH)
    .replace(/[\uD800-\uDBFF]$/u, "")
    .replace(/[\uD800-\uDFFF]/gu, "\uFFFD");
}

export function validateSearchState(search: Record<string, unknown>): SearchState {
  const query = search.q;
  const clipped =
    query === null || ["string", "number", "boolean"].includes(typeof query)
      ? clipSearchQuery(String(query))
      : undefined;
  const q = clipped?.trim() ? clipped : undefined;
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
