import { useEffect } from "react";
import displayFaces from "@/styles-site-display-fonts.css?url";
import localDisplayFaces from "@/styles-font-subsets-display.css?url";

// The local subsets cover the common glyphs in published copy. The full Unicode
// snapshot is a fallback for other glyphs, so it can follow the first view.
export function DeferredDisplayFonts() {
  useEffect(() => {
    const load = () => {
      const sheets = Array.from(
        document.head.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]'),
      );
      if (sheets.some((link) => link.getAttribute("href") === displayFaces)) return;
      const local = sheets.find((link) => link.getAttribute("href") === localDisplayFaces);
      if (!local) return;
      const link = document.createElement("link");
      link.rel = "stylesheet";
      link.href = displayFaces;
      link.setAttribute("fetchpriority", "low");
      link.addEventListener("error", () => link.remove(), { once: true });
      // The local glyphs keep their priority even after the fallback arrives.
      local.before(link);
    };
    if (document.readyState === "complete") load();
    else window.addEventListener("load", load, { once: true });
    return () => window.removeEventListener("load", load);
  }, []);
  return null;
}
