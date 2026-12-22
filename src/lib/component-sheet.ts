import { preinit } from "react-dom";

/**
 * Link a component's own stylesheet from its render, after every route sheet.
 *
 * Not `<link rel="stylesheet" precedence>` in its markup: React will not show
 * a component before such a sheet is in. On an in-app visit to a page that is
 * the first to use one, the whole new page fell back to the router outlet's
 * empty fallback: the old page was hidden and the screen stayed bare for
 * React's 300 ms fallback throttle, though the sheet had arrived long before
 * the page's own sheets had (2026-12-17: home to the library, 338 ms). The
 * server still writes the link into the head, so a direct visit paints with it.
 */
export function linkComponentSheet(href: string) {
  preinit(href, { as: "style", precedence: "component" });
}
