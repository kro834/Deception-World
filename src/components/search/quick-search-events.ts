// Opening the quick search from anywhere, and warming its chunk. The overlay
// module (and the search index it imports) loads only through loadQuickSearch.
import { importWithRetry } from "@/lib/chunk-retry.js";

export const QUICK_SEARCH_OPEN_EVENT = "dw:quick-search";
export const loadQuickSearch = () => import("./quick-search-dialog");
/** The overlay's chunk for an open. A failed module fetch stays failed under
 * its URL (src/lib/chunk-retry.js; a failed warm-up, or the open before), so a
 * failure is followed at once by one more import under a fresh URL. A slow
 * link is waited for, as before (no timeout). */
export const loadQuickSearchForOpen = () =>
  importWithRetry(loadQuickSearch, { attempts: 2, delays: [0], timeoutMs: 0 });

/** Opens the quick search from anywhere (the side menu's entry). */
export function openQuickSearch() {
  window.dispatchEvent(new CustomEvent(QUICK_SEARCH_OPEN_EVENT));
}

/** Warms the overlay chunk when an entry to it is pointed at or focused. */
export function prefetchQuickSearch() {
  const { connection } = navigator as Navigator & {
    connection?: { saveData?: boolean; effectiveType?: string };
  };
  if (
    document.hidden ||
    connection?.saveData ||
    /^(slow-)?2g$/.test(connection?.effectiveType ?? "")
  )
    return;
  void loadQuickSearch().catch(() => undefined);
}
