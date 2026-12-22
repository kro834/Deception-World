/**
 * Inline head script for every page. A reloaded or revisited document is put
 * back at the reader's offset more than once while it is still growing. A
 * browser with scroll anchoring picks a line of text at the first, clamped
 * offset, and moves the page by however far that line went after the right
 * offset is back: /riders/saga reloaded at its foot went from 1662 to 376 in
 * about one reload of twenty. Switched off with the offset it is too late: the
 * line is picked already. watchReturnedPages (route-return-position.ts) takes
 * the pause over and ends it.
 */
export const RETURN_ANCHORING_SCRIPT = `(function () {
  try {
    var entry = performance.getEntriesByType("navigation")[0];
    if (document.readyState === "loading" && entry && /^(reload|back_forward)$/.test(entry.type))
      document.documentElement.style.overflowAnchor = "none";
  } catch (error) {
    /* The page is still put back; only the browser may move it after that. */
  }
})();`;
