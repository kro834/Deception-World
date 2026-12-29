import { useEffect, useRef } from "react";
import { useRouterState } from "@tanstack/react-router";
import phoneLandscapeCss from "@/styles-phone-landscape-menu.css?inline";

const landscapeMedia = "(max-height: 500px) and (orientation: landscape)";

/** iPhone-only scroll policy using the shared compact-menu spring and shell. */
export function PhoneLandscapeMenu() {
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const refresh = useRef<(() => void) | undefined>(undefined);

  useEffect(() => {
    if (!/iPhone/i.test(navigator.userAgent || "")) return;
    const landscape = window.matchMedia(landscapeMedia);
    // Keep the original bar usable if the document blocks inline styles.
    const sheet = getComputedStyle(document.documentElement)
      .getPropertyValue("--phone-landscape-sheet")
      .trim();
    if (!landscape.matches || sheet !== "ready") return;
    let active = true;
    let dispose: (() => void) | undefined;
    void import("@/lib/phone-landscape-menu.js").then(
      ({ refreshPhoneLandscapeMenu, watchPhoneLandscapeMenu }) => {
        if (!active || !landscape.matches) return;
        dispose = watchPhoneLandscapeMenu();
        refresh.current = refreshPhoneLandscapeMenu;
      },
      () => {
        // The menu remains accessible with the default scroll policy.
      },
    );
    return () => {
      active = false;
      refresh.current = undefined;
      dispose?.();
    };
  }, []);

  useEffect(() => refresh.current?.(), [pathname]);
  // This component is lazy-loaded only in short landscape. Its rules travel
  // with it, so a failed standalone sheet cannot leave the controller running
  // without its layout. The stable resource key keeps one sheet across turns.
  return (
    <style href="dw-phone-landscape-menu" media={landscapeMedia} precedence="default">
      {phoneLandscapeCss}
    </style>
  );
}
