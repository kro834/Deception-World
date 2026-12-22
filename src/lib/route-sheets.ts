import type { AnyRouter } from "@tanstack/react-router";

/* The router links a page's stylesheets when it renders the page, and it can
   only render once the page's code is here. On a slow line the reader then
   waited another round trip, after the code (and after the cover's own hold),
   for sheets whose addresses were known at the press. This asks for them
   beside the code.

   The address is written in full on purpose. React takes a preload it finds
   under a sheet's own href for a sheet that has already arrived, and shows the
   page without waiting for it: a flash of the page unstyled. It does not see
   this one. It adds its own, the browser joins the two into one request, and
   the page still appears only with its sheets. */
export function preloadRouteSheets(router: AnyRouter, to: string, page: Document = document) {
  try {
    const known = new Set(
      Array.from(
        page.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"], link[rel="preload"][as="style"]'),
        (link) => link.href,
      ),
    );
    const matches = router.matchRoutes(router.buildLocation({ to } as never));
    for (const match of matches) {
      const { head } = router.routesById[match.routeId].options;
      const { links } = head?.({ matches, match, params: match.params }) ?? {};
      for (const link of links ?? []) {
        if (link?.rel !== "stylesheet" || !link.href) continue;
        const { href } = new URL(link.href, page.baseURI);
        if (known.has(href)) continue;
        known.add(href);
        page.head.append(
          Object.assign(page.createElement("link"), { rel: "preload", as: "style", href }),
        );
      }
    }
  } catch {
    // The router asks for them itself when it renders the page.
  }
}
