/** The dashboard (CommandDeck) is the initial screen for a fresh visitor;
 *  the opening sequence plays only when explicitly requested (?opening=1 / ?opening-audit). */
export function validateCommandDeckSearch(search: Record<string, unknown>): {
  view?: "works";
  opening?: true;
  "opening-audit"?: true;
} {
  const enabled = (value: unknown) => value === true || value === 1 || value === "1";
  return {
    ...(search.view === "works" ? { view: "works" as const } : {}),
    ...(enabled(search.opening) ? { opening: true as const } : {}),
    ...(search["opening-audit"] === "" || enabled(search["opening-audit"])
      ? { "opening-audit": true as const }
      : {}),
  };
}

export function showsOpening(search: ReturnType<typeof validateCommandDeckSearch>) {
  return search.opening === true || search["opening-audit"] === true;
}

// The cinematic opening is opt-in via /?opening=1 (the header replay control).
export function isDocumentEntryOpening() {
  return false;
}

export function endDocumentEntryOpening() {
  // Retained as a no-op for caller compatibility.
}

export const WORLD_ENTRY_KEY = "deception-world:world-entry:v1";

/** Save only after the World route has actually mounted, not on a pending click. */
export function rememberWorldEntry(storage?: Pick<Storage, "setItem">) {
  try {
    (storage ?? window.localStorage).setItem(WORLD_ENTRY_KEY, "1");
  } catch {
    // The entrance stays usable if the browser disallows storage.
  }
}

/** Plain returning document visits can skip the entrance without a hydration
 * wait. Explicit links, in-site navigation and history traversal still work. */
export const RETURNING_WORLD_ENTRY_SCRIPT = `(function () {
  var here = window.location;
  if (document.readyState !== "loading" || here.pathname !== "/" || here.search || here.hash) return;
  try {
    var nav = performance.getEntriesByType("navigation")[0];
    if (!nav || (nav.type !== "navigate" && nav.type !== "reload")) return;
    if (nav.type === "navigate" && document.referrer &&
        new URL(document.referrer).origin === here.origin) return;
    if (window.localStorage.getItem("${WORLD_ENTRY_KEY}") === "1") here.replace("/world");
  } catch {
    /* Unsupported navigation or unavailable storage: keep the dashboard. */
  }
})();`;
