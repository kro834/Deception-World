import { useRouterState } from "@tanstack/react-router";
import { preload } from "react-dom";
import platesCssUrl from "@/styles-plates.css?url";
import { linkComponentSheet } from "@/lib/component-sheet";

/** Links the shared sheet of plates, doors and controls (`.pk-*`, `--pk-*`)
 * once, after the route's own. <PagePeak/> brings it along. */
export function PlateSheet() {
  linkComponentSheet(platesCssUrl);
  return null;
}

/** On "/", which wears none of it, the sheet is only fetched. Applied there it
 * restyled the whole dashboard a moment after its first paint. The path changes
 * as soon as a link is followed, before the next page stands: that applies it. */
export function PlateSheetAhead() {
  const leaving = useRouterState({ select: (state) => state.location.pathname !== "/" });
  if (leaving) linkComponentSheet(platesCssUrl);
  else preload(platesCssUrl, { as: "style", fetchPriority: "low" });
  return null;
}
