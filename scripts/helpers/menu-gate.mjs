// The side menu's gate on page stylesheets (owner, 2026-12-17, O5:
// 「html[data-side-menu-open] から ~477 のページセレクタを切り離す」).
//
// The open menu makes every page branch beside its own path inert
// (world-chrome.tsx). A page rule therefore stands down under the menu with
// `:not([inert], [inert] *)` on the element it styles, instead of
// `:not([data-side-menu-open])` on <html>: same specificity, same elements,
// and opening or closing the menu no longer restyles the whole page. Rules
// whose subject is the page root itself (html, body, the page's main, which
// sit on the menu's own path and never go inert) keep the root flag. The
// scroll lock (styles-world/25.css) keeps html[data-side-menu-open="true"].
//
// These helpers let the page-sheet tests keep pinning "behind the full gate"
// in its new form, not drop the menu condition.

export const MENU_SUBJECT_GATE = ":not([inert], [inert] *)";
export const MENU_ROOT_GATE = ":not([data-side-menu-open])";

const flat = (selector) => selector.replace(/\s+/g, " ").trim();

/** Index of the first top-level "::" (pseudo-element) in a selector, or -1. */
function pseudoElementAt(selector) {
  let depth = 0;
  for (let i = 0; i < selector.length - 1; i++) {
    const c = selector[i];
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (depth === 0 && c === ":" && selector[i + 1] === ":") return i;
  }
  return -1;
}

/** The selector's last compound (its subject), pseudo-element included. */
export function subjectCompound(selector) {
  const text = flat(selector);
  let depth = 0;
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (depth === 0 && /[\s>+~]/.test(c)) start = i + 1;
  }
  return text.slice(start);
}

/** True when the selector stands down under the open menu, in either form. */
export function menuGated(selector) {
  const text = flat(selector);
  const subject = subjectCompound(text);
  const at = pseudoElementAt(subject);
  const own = at < 0 ? subject : subject.slice(0, at);
  return own.endsWith(MENU_SUBJECT_GATE) || text.includes(MENU_ROOT_GATE);
}

/** A selector list split at its top-level commas. */
export function selectorList(selector) {
  const out = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < selector.length; i++) {
    const c = selector[i];
    if (c === "(" || c === "[") depth++;
    else if (c === ")" || c === "]") depth--;
    else if (depth === 0 && c === ",") {
      out.push(flat(selector.slice(start, i)));
      start = i + 1;
    }
  }
  out.push(flat(selector.slice(start)));
  return out.filter(Boolean);
}

/** Every selector in the list stands down under the open menu. */
export const everyMenuGated = (selector) => selectorList(selector).every(menuGated);

/**
 * The selector without its subject's inert gate, for matching a rule by the
 * element it styles. Check the gate itself with menuGated().
 */
export const withoutMenuGate = (selector) => selector.split(MENU_SUBJECT_GATE).join("");

/**
 * The selector as it read before O5: the subject's inert gate moved back to
 * <html> as `:not([data-side-menu-open])` (after an economy clause when there
 * is one, else right after `html` and its attribute filters). A selector
 * without the subject gate is returned unchanged, so a rule that lost its
 * menu condition still fails a check written against the full gate.
 */
export function legacyMenuGate(selector) {
  const text = flat(selector);
  const subject = subjectCompound(text);
  const at = pseudoElementAt(subject);
  const own = at < 0 ? subject : subject.slice(0, at);
  if (!own.endsWith(MENU_SUBJECT_GATE)) return text;
  const restored =
    own.slice(0, -MENU_SUBJECT_GATE.length) + (at < 0 ? "" : subject.slice(at));
  const body = text.slice(0, text.length - subject.length) + restored;
  if (body.startsWith('html:not([data-world-effects="economy"])'))
    return body.replace(
      'html:not([data-world-effects="economy"])',
      'html:not([data-world-effects="economy"])' + MENU_ROOT_GATE,
    );
  return body.replace(/^html((?:\[[^\]]*\])*)/, (m, attrs) => `html${attrs}${MENU_ROOT_GATE}`);
}
