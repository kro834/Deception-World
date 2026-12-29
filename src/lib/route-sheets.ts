import type { AnyRouter } from "@tanstack/react-router";

const routeSheetHints = new WeakSet<HTMLLinkElement>();

function retryFailedRouteSheet(event: Event) {
  const sheet = event.target as HTMLLinkElement | null;
  const head = event.currentTarget as HTMLHeadElement;
  if (sheet?.rel !== "stylesheet" || sheet.parentElement !== head) return;
  const hint = Array.from(head.querySelectorAll<HTMLLinkElement>('link[rel="preload"][as="style"]'))
    .find((link) => routeSheetHints.has(link) && link.href === sheet.href);
  if (!hint) return;
  routeSheetHints.delete(hint);

  const url = new URL(sheet.href);
  if (url.origin !== head.ownerDocument.location?.origin || url.searchParams.has("retry")) return;
  url.searchParams.set("retry", "1");
  // Do not double-request a retry already being handled by early CSS recovery.
  if (Array.from(head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"], link[rel="preload"][as="style"]'))
    .some((link) => link.href === url.href)) return;
  const copy = sheet.cloneNode() as HTMLLinkElement;
  copy.href = url.href;
  sheet.after(copy);

  // Route head links can be removed on navigation. The retry must not
  // outlive the stylesheet whose position and media it inherits.
  const Observer = head.ownerDocument.defaultView?.MutationObserver;
  if (Observer) {
    const observer = new Observer(() => {
      if (sheet.parentElement === head && copy.parentElement === head) return;
      observer.disconnect();
      if (sheet.parentElement !== head) copy.remove();
    });
    observer.observe(head, { childList: true });
  }
}

/* The router links a page's stylesheets when it renders the page, and it can
   only render once the page's code is here. On a slow line the reader then
   waited another round trip, after the code (and after the cover's own hold),
   for sheets whose addresses were known at the press. This asks for them
   beside the code.

   The address is written in full on purpose. React takes a preload it finds
   under a sheet's own href for a sheet that has already arrived, and shows the
   page without waiting for it: a flash of the page unstyled. It does not see
   this one. It adds its own, the browser joins the two into one request, and
   the page still appears only with its sheets.

   Rexonance's declared font hints start here as well so the faces can load
   under the cover once the reader has chosen the page. */
export function preloadRouteSheets(router: AnyRouter, to: string, page: Document = document) {
  try {
    page.head.addEventListener("error", retryFailedRouteSheet, true);
    const known = new Set(
      Array.from(
        page.querySelectorAll<HTMLLinkElement>(
          'link[rel="stylesheet"], link[rel="preload"]:is([as="style"], [as="font"])',
        ),
        (link) => `${link.rel === "stylesheet" ? "style" : link.as}:${link.href}`,
      ),
    );
    const matches = router.matchRoutes(router.buildLocation({ to } as never));
    for (const match of matches) {
      const { head } = router.routesById[match.routeId].options;
      const { links } = head?.({ matches, match, params: match.params }) ?? {};
      for (const link of links ?? []) {
        if (!link?.href) continue;
        const font = to === "/rexonance-saga" && link.rel === "preload" && link.as === "font";
        if (link.rel !== "stylesheet" && !font) continue;
        const { href } = new URL(link.href, page.baseURI);
        const as = font ? "font" : "style";
        const key = `${as}:${href}`;
        if (known.has(key)) continue;
        known.add(key);
        const hint = Object.assign(page.createElement("link"), { rel: "preload", as, href });
        if (font) {
          hint.crossOrigin = link.crossOrigin ?? "anonymous";
          if (link.type) hint.type = link.type;
          if (link.media) hint.media = link.media;
        }
        if (!font) routeSheetHints.add(hint);
        page.head.append(hint);
      }
    }
  } catch {
    // The router asks for them itself when it renders the page.
  }
}
