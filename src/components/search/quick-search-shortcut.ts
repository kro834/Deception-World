export const QUICK_SEARCH_QUERY_LIMIT = 120;

/** When "/" or Ctrl/⌘+K may open the quick search. Pure, for the root host. */
export type ShortcutEvent = {
  key: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey?: boolean;
  defaultPrevented: boolean;
  isComposing?: boolean;
  keyCode?: number;
  repeat?: boolean;
};

export function isQuickSearchShortcut(event: ShortcutEvent): boolean {
  if (event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.repeat)
    return false;
  if (event.key === "/" && !event.ctrlKey && !event.metaKey && !event.altKey) return true;
  return (
    (event.key === "k" || event.key === "K") &&
    (event.ctrlKey || event.metaKey) &&
    !event.altKey &&
    !event.shiftKey
  );
}

/** Typing places: fields, editable text and anything inside a dialog. */
export function isTypingTarget(target: EventTarget | null): boolean {
  if (!target || typeof (target as Element).closest !== "function") return false;
  const element = target as HTMLElement;
  if (element.isContentEditable) return true;
  return Boolean(
    element.closest(
      'input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="textbox"], [role="combobox"], dialog, [role="dialog"], [role="alertdialog"]',
    ),
  );
}

/** The opening (title) route, a load cover, an open dialog or the open side
 * menu all keep the page's own keys. */
export function quickSearchBlocked(doc: Document, pathname: string): boolean {
  // The dashboard and the title share "/". Allow only the mounted deck,
  // including a return from the title, never the title or its loading gap.
  if (pathname === "/" && (!doc.querySelector(".command-deck") || doc.querySelector(".cine-stage")))
    return true;
  if (doc.documentElement.hasAttribute("data-loading")) return true;
  if (doc.querySelector('#site-side-panel[data-open="true"]')) return true;
  // The root's styling flag can lag a native close by one microtask.
  return Boolean(
    doc.querySelector(
      'dialog[open], [role="dialog"][aria-modal="true"]:not([aria-hidden="true"]):not(#site-side-panel)',
    ),
  );
}
