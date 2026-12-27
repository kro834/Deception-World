import { useSyncExternalStore } from "react";
import { getColourRange, setWideColours, subscribeColourRange } from "@/lib/colour-range";

/** A row of the settings list, wearing the shared switch. */
export function ColourRangeToggle() {
  const range = useSyncExternalStore(
    subscribeColourRange,
    getColourRange,
    () => "unavailable" as const,
  );
  if (range === "unavailable") return null;
  const wide = range === "on";
  return (
    <button
      type="button"
      className="side-panel-zeus-toggle colour-range-toggle"
      aria-pressed={wide}
      onClick={() => setWideColours(!wide)}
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
