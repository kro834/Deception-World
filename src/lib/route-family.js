/** The path of the page on screen. The router moves `location` as soon as
 * another page is asked for and swaps `matches` in the commit that shows it.
 * Read from the request, <html data-family> put the next page's family on the
 * page being left: the World's 5,500 elements were restyled and laid out again
 * for a page that was about to go, and showed it. An address no route knows
 * matches the root alone, so it keeps the address.
 * @param {{ location: { pathname: string }, matches: readonly { routeId: string, pathname: string }[] }} state */
export function getPresentedPathname({ location, matches }) {
  const page = matches.at(-1);
  return !page || page.routeId === "__root__" ? location.pathname : page.pathname;
}

/** Which family of pages a path belongs to. Resolved from the route on the
 * server too, so <html data-family> is right before paint and a family's
 * stylesheet can scope itself even after the visitor's earlier pages have
 * left their sheets in the document (route stylesheets persist on client
 * navigation). */
export function getRouteFamily(pathname) {
  const path = pathname.replace(/\/$/, "").toLowerCase() || "/";
  if (path === "/") return "opening";
  if (path === "/world") return "world";
  if (/^\/(?:riders|managers|characters)\/[^/]+$/.test(path)) return "dossier";
  if (path === "/dream-chapter") return "dream";
  if (
    path === "/rexonance-saga" ||
    path === "/extreme-saga" ||
    path === "/far-from-saga" ||
    path === "/illusionculum-saga" ||
    path === "/meta-unitas-saga" ||
    path === "/rexonance-saga-s-quasar" ||
    path === "/final-stage" ||
    path === "/saga-cinema"
  ) {
    return "special";
  }
  if (path === "/gallery" || path === "/gallery-tours" || path === "/exhibition") return "gallery";
  if (path === "/library" || path === "/search") return "library";
  if (path === "/form-archive") return "archive";
  return "utility";
}

/** The pages whose component calls useWorldMode(). The server marks their
 * <html> data-mode="world" (src/routes/__root.tsx), so the first paint already
 * has that mode's rules. Set by the hook alone it arrived with hydration, under
 * a reader's eyes: the menu button grew from 44 to 48px and moved, the driver
 * page dropped by 4px, fragment targets gained 96px of scroll padding, and the
 * whole document was restyled. /world is not here: its own head script does
 * this (mirage-boot-gate.js), because the router also runs it on arrivals. */
export function startsInWorldMode(pathname) {
  switch (getRouteFamily(pathname)) {
    case "dossier":
    case "dream":
    case "special":
    case "library":
    case "archive":
      return true;
  }
  const path = pathname.replace(/\/$/, "").toLowerCase();
  return (
    path === "/gallery" ||
    path === "/gallery-tours" ||
    path === "/world-map" ||
    path === "/ex-saga-driver" ||
    path === "/transformation-lab" ||
    path.startsWith("/world/ep/")
  );
}
