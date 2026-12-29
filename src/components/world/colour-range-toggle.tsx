import { useCallback, useRef, useSyncExternalStore } from "react";
import { getColourRange, setWideColours, subscribeColourRange } from "@/lib/colour-range";

/** A row of the settings list, wearing the shared switch. */
export function ColourRangeToggle() {
  const toggleRef = useRef<HTMLButtonElement>(null);
  const subscribe = useCallback(
    (changed: () => void) =>
      subscribeColourRange(() => {
        const toggle = toggleRef.current;
        if (
          toggle &&
          toggle.ownerDocument.activeElement === toggle &&
          getColourRange() === "unavailable"
        ) {
          // Move to the next settings link before the focused switch is removed.
          const next = toggle.nextElementSibling;
          if (next instanceof HTMLAnchorElement) next.focus({ preventScroll: true });
        }
        changed();
      }),
    [],
  );
  const range = useSyncExternalStore(
    subscribe,
    getColourRange,
    () => "unavailable" as const,
  );
  if (range === "unavailable") return null;
  const wide = range === "on";
  // Keep the row focusable while the system colours take priority.
  return (
    <button
      ref={toggleRef}
      type="button"
      className="side-panel-zeus-toggle colour-range-toggle"
      aria-pressed={wide}
      aria-disabled={range === "disabled" || undefined}
      onClick={() => {
        const current = getColourRange();
        if (current === "on" || current === "off") setWideColours(current === "off");
      }}
    >
      <span>
        <b>広色域</b>
      </span>
      <i aria-hidden="true">
        <em>{wide ? "ON" : "OFF"}</em>
        <u />
      </i>
    </button>
  );
}
