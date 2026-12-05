/** The dashboard (CommandDeck) is always the initial screen on "/";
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

// Owner (2026-12-06): opening "/" always displays the CommandDeck dashboard
// (World / ディセプションワールド 01/03) first; the cinematic opening is
// opt-in via /?opening=1 (the header replay control).
export function isDocumentEntryOpening() {
  return false;
}

export function endDocumentEntryOpening() {
  // Retained as a no-op for caller compatibility.
}
