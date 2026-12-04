import type { KeyboardEvent } from "react";

/** The native modal has focus, but its reading panel is the actual scroller. */
export function scrollDossierPickup(
  event: KeyboardEvent<HTMLDialogElement>,
  panelSelector: string,
) {
  if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return false;
  const target = event.target;
  if (!(target instanceof Element) || !event.currentTarget.contains(target)) return false;
  if (target.closest("input, textarea, select, [contenteditable]")) return false;
  if (event.key === " " && target.closest("button, a[href], summary")) return false;
  const panel = event.currentTarget.querySelector<HTMLElement>(panelSelector);
  if (!panel || panel.scrollHeight <= panel.clientHeight) return false;
  const page = Math.max(40, panel.clientHeight - 48);
  let top: number;
  switch (event.key) {
    case "ArrowDown":
      top = panel.scrollTop + 40;
      break;
    case "ArrowUp":
      top = panel.scrollTop - 40;
      break;
    case "PageDown":
      top = panel.scrollTop + page;
      break;
    case "PageUp":
      top = panel.scrollTop - page;
      break;
    case " ":
      top = panel.scrollTop + (event.shiftKey ? -page : page);
      break;
    case "Home":
      top = 0;
      break;
    case "End":
      top = panel.scrollHeight - panel.clientHeight;
      break;
    default:
      return false;
  }
  event.preventDefault();
  panel.scrollTo({ top, behavior: "instant" });
  return true;
}
