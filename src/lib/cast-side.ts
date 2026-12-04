/* The side the cast shows (手首で裏返す, owner 2026-12-03: 「案３と案５を実装して」):
   the person, or the rider that person becomes. Stored in localStorage and
   mirrored on <html data-side>, set by a head script before the first
   paint, so every page renders the chosen side as a still: no turn on load
   or on a route change, and no flash of the other side before hydration.
   Only a finished turn changes it (writeCastSide). No React and no "@/"
   imports here, so node tests can load it. */

export const CAST_SIDE_STORAGE_KEY = "deception-world:cast-side:v1";
export const CAST_SIDE_ATTRIBUTE = "data-side";
export const CAST_SIDE_EVENT = "dw-cast-side-change";
export type CastSide = "human" | "rider";

export const normalizeCastSide = (value: unknown): CastSide =>
  value === "rider" ? "rider" : "human";

/** Runs while <head> is parsed. */
export const CAST_SIDE_SCRIPT = `(function(){var r=document.documentElement,s="human";try{if(window.localStorage.getItem(${JSON.stringify(CAST_SIDE_STORAGE_KEY)})==="rider")s="rider"}catch(_){}r.setAttribute(${JSON.stringify(CAST_SIDE_ATTRIBUTE)},s)})();`;

export function getCastSideSnapshot(): CastSide {
  if (typeof document === "undefined") return "human";
  return normalizeCastSide(document.documentElement.getAttribute(CAST_SIDE_ATTRIBUTE));
}

export const getCastSideServerSnapshot = (): CastSide => "human";

export function readCastSide(): CastSide {
  if (typeof document !== "undefined" && document.documentElement.hasAttribute(CAST_SIDE_ATTRIBUTE)) {
    return getCastSideSnapshot();
  }
  try {
    return normalizeCastSide(window.localStorage.getItem(CAST_SIDE_STORAGE_KEY));
  } catch {
    return "human";
  }
}

export function writeCastSide(side: CastSide) {
  const next = normalizeCastSide(side);
  try {
    if (next === "rider") window.localStorage.setItem(CAST_SIDE_STORAGE_KEY, "rider");
    else window.localStorage.removeItem(CAST_SIDE_STORAGE_KEY);
  } catch {
    // Private modes without storage keep the side for this page only.
  }
  document.documentElement.setAttribute(CAST_SIDE_ATTRIBUTE, next);
  window.dispatchEvent(new CustomEvent(CAST_SIDE_EVENT, { detail: next }));
}

/** useSyncExternalStore's subscribe. Another tab's turn applies here as a
    still (the attribute only; nothing turns). */
export function subscribeCastSide(onChange: () => void) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== CAST_SIDE_STORAGE_KEY && event.key !== null) return;
    document.documentElement.setAttribute(CAST_SIDE_ATTRIBUTE, normalizeCastSide(event.newValue));
    onChange();
  };
  window.addEventListener(CAST_SIDE_EVENT, onChange);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(CAST_SIDE_EVENT, onChange);
    window.removeEventListener("storage", onStorage);
  };
}

/** Whether a 六詠 file opens on 変身記録 rather than 人物紹介: the rider side,
    no anchor in the address, the file still on its first part, a 変身記録
    part to open, and not a return from the form archive (that return has its
    own target). One predicate for the parse-time script and the mount
    effect, so the two never disagree. Plain ES5 on purpose: its source is
    serialised into DOSSIER_SIDE_PART_SCRIPT. */
export function sideOpensForms(
  side: string | null,
  hash: string,
  part: string | null,
  hasForms: boolean,
  archiveReturn: boolean,
): boolean {
  return side === "rider" && !hash && part === "dossier-profile" && hasForms === true && !archiveReturn;
}

/** The part's position on the d1 orbit, the short way round (the orbit's
    own formula, dossier-orbit.tsx). */
export function orbitShortWay(index: number, count: number) {
  return index > count / 2 ? index - count : index;
}

/** Rendered as the orbit nav's next sibling on 六詠 files: while the server
    HTML is parsed it opens 変身記録 on the rider side, so the first paint
    already shows that part (the stylesheets read the nav's data-part). React
    never runs it on the client; the mount effect adopts what it did. */
export const DOSSIER_SIDE_PART_SCRIPT = `(function(){try{var n=document.currentScript&&document.currentScript.previousElementSibling;if(!n||n.tagName!=="NAV")return;var r=document.documentElement,h=window.history.state,t=document.getElementById("dossier-orbit-tab-form-records"),k=(${sideOpensForms.toString()})(r.getAttribute(${JSON.stringify(CAST_SIDE_ATTRIBUTE)}),window.location.hash,n.getAttribute("data-part"),!!t&&n.contains(t),r.getAttribute("data-route-restoring")==="true"&&!!h&&typeof h.dossierArchiveReturn==="boolean");if(!k)return;var b=n.querySelectorAll('[role="tab"]'),c=b.length,i=0;for(;i<c;i++)if(b[i]===t)break;n.setAttribute("data-part","form-records");n.style.setProperty("--d1-turn",String(i>c/2?i-c:i))}catch(_){}})();`;
