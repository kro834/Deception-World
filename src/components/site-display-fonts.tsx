import { useEffect } from "react";
import coreFaces from "@/styles-opening-fonts.css?url";
import localCoreFaces from "@/styles-font-subsets-core.css?url";
import displayFaces from "@/styles-site-display-fonts.css?url";
import localDisplayFaces from "@/styles-font-subsets-display.css?url";

// The local subsets cover the common glyphs in published copy. The full Unicode
// snapshot is a fallback for other glyphs, so it can follow the first view.
function useDeferredFaces(fallback: string, subset: string, routeOnly = false) {
  useEffect(() => {
    let owned: HTMLLinkElement | undefined;
    const load = () => {
      const sheets = Array.from(
        document.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
      );
      if (sheets.some((link) => link.getAttribute("href") === fallback)) return;
      const local = sheets.find((link) => link.getAttribute("href") === subset);
      if (!local) return;
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = fallback;
      link.setAttribute("fetchpriority", "low");
      link.addEventListener("error", () => link.remove(), { once: true });
      if (routeOnly) {
        // WebKit can also hold later dialog styles behind a pending font
        // sheet after window.load. Activate this fallback only on arrival.
        link.media = "not all";
        link.addEventListener("load", () => {
          // Changing the link itself can fetch an uncached sheet again in WebKit.
          if (link.sheet) link.sheet.media.mediaText = "all";
          else link.media = "all";
        }, { once: true });
      }
      // The local glyphs keep their priority even after the fallback arrives.
      local.before(link);
      if (routeOnly) owned = link;
    };
    if (document.readyState === "complete") load();
    else window.addEventListener("load", load, { once: true });
    return () => {
      window.removeEventListener("load", load);
      owned?.remove();
    };
  }, [fallback, subset, routeOnly]);
}

export function DeferredDreamFonts({ href, subset }: { href: string; subset: string }) {
  useDeferredFaces(href, subset, true);
  return null;
}

export function DeferredCoreFonts() {
  useDeferredFaces(coreFaces, localCoreFaces);
  return null;
}

export function DeferredDisplayFonts() {
  useDeferredFaces(displayFaces, localDisplayFaces);
  return null;
}
