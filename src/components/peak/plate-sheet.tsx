import platesCssUrl from "@/styles-plates.css?url";
import { linkComponentSheet } from "@/lib/component-sheet";

/** Links the shared sheet of plates, doors and controls (`.pk-*`, `--pk-*`)
 * once, after the route's own. <PagePeak/> brings it along. */
export function PlateSheet() {
  linkComponentSheet(platesCssUrl);
  return null;
}
