import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { TeloborosForm } from "@/lib/teloboros-artwork";
import { startUltraStars, ultraStarsAllowed } from "./teloboros-ultra";

export const PORTRAIT = { width: 1086, height: 1448 } as const;
export type PortraitSources = Record<TeloborosForm, string>;
const PORTRAIT_WAIT_MS = 8000;

export function usePortraitArmor<Stage extends HTMLElement>(form: TeloborosForm, attempt = 0) {
  const [displayed, setDisplayed] = useState<TeloborosForm>(form);
  const [activeAssembly, setActiveAssembly] = useState<PortraitSources | null>(null);
  const [unavailable, setUnavailable] = useState<TeloborosForm | null>(null);
  const shown = useRef<TeloborosForm>(form);
  const wanted = useRef<TeloborosForm>(form);
  const painted = useRef<TeloborosForm | null>(null);
  const active = useRef(false);
  const pageHeld = useRef(false);
  const stopWatching = useRef<(() => void) | null>(null);
  const stars = useRef<ReturnType<typeof startUltraStars> | null>(null);
  const stage = useRef<Stage>(null);
  const portraits = useRef<Partial<Record<TeloborosForm, HTMLImageElement | null>>>({});

  useLayoutEffect(() => {
    wanted.current = form;
    painted.current = null;
  }, [form]);
  useEffect(() => () => {
    painted.current = null;
    stars.current?.stop();
  }, []);

  const settleArmor = useCallback((target: TeloborosForm, paintedToEnd = false) => {
    if (wanted.current !== target) return;
    if (paintedToEnd && stars.current) {
      // A late field can still be bright at the end of the portrait's motion.
      // Hold the finished picture under the field's fade until both are done.
      painted.current = target;
      stars.current.retire();
      return;
    }
    painted.current = null;
    active.current = false;
    stopWatching.current?.();
    stopWatching.current = null;
    stars.current?.stop();
    stars.current = null;
    const image = portraits.current[target];
    if (image?.naturalWidth) {
      shown.current = target;
      setDisplayed(target);
    } else if (image?.complete) setUnavailable(target);
    setActiveAssembly(null);
  }, []);

  useEffect(() => {
    const hide = () => {
      pageHeld.current = true;
      if (active.current) settleArmor(wanted.current);
    };
    const show = () => { pageHeld.current = false; };
    window.addEventListener("pagehide", hide);
    window.addEventListener("pageshow", show);
    return () => {
      window.removeEventListener("pagehide", hide);
      window.removeEventListener("pageshow", show);
    };
  }, [settleArmor]);

  useEffect(() => {
    let cancelled = false;
    let deadline = 0;
    setUnavailable(null);

    const figure = stage.current;
    const portrait = portraits.current[form];
    if (!figure || !portrait) return;

    const isCurrent = () => !cancelled && wanted.current === form;
    const clearDeadline = () => { window.clearTimeout(deadline); deadline = 0; };
    let awaitLoad = false;
    const markFailure = () => {
      clearDeadline();
      awaitLoad = true;
      if (isCurrent()) setUnavailable(form);
    };
    const loaded = () => {
      if (!isCurrent()) return;
      setUnavailable(null);
      // A responsive candidate can replace the one decode() was waiting for.
      // Its eventual load must still finish the requested form change.
      if (awaitLoad || (!active.current && shown.current !== form && !deadline)) {
        clearDeadline();
        settleArmor(form);
      }
    };
    portrait.addEventListener("load", loaded);
    portrait.addEventListener("error", markFailure);
    // A failed request can complete before hydration. An untouched lazy
    // portrait also reports complete while it has no selected candidate.
    if (portrait.complete && (portrait.currentSrc || portrait.loading !== "lazy") && portrait.naturalWidth === 0) {
      markFailure();
    }

    const canAnimatePortrait = () => {
      if (pageHeld.current || document.hidden || document.documentElement.dataset.routeCover || !ultraStarsAllowed()) return false;
      const bounds = figure.getBoundingClientRect();
      return bounds.width > 0 && bounds.height > 0 && bounds.bottom > 0 && bounds.top < window.innerHeight;
    };
    const watchMotion = () => {
      const settleWhenMotionStops = () => {
        if (!cancelled && active.current && !canAnimatePortrait()) settleArmor(form);
      };
      const media = [matchMedia("(prefers-reduced-motion: reduce)"), matchMedia("(forced-colors: active)")];
      media.forEach((query) => query.addEventListener("change", settleWhenMotionStops));
      document.addEventListener("visibilitychange", settleWhenMotionStops);

      const settings = new MutationObserver(settleWhenMotionStops);
      settings.observe(document.documentElement, {
        attributes: true,
        attributeFilter: ["data-world-effects", "data-site-motion-disabled", "data-route-cover"],
      });
      const viewport = new IntersectionObserver(([entry]) => {
        if (!entry.isIntersecting && !cancelled && active.current) settleArmor(form);
      });
      viewport.observe(figure);
      return () => {
        media.forEach((query) => query.removeEventListener("change", settleWhenMotionStops));
        document.removeEventListener("visibilitychange", settleWhenMotionStops);
        settings.disconnect();
        viewport.disconnect();
      };
    };

    if (active.current) {
      // Reverse the plates in place. The old field yields without flashing a
      // second burst or gathering toward a form that is no longer selected.
      if (canAnimatePortrait()) {
        stars.current?.retire();
        stopWatching.current = watchMotion();
      } else settleArmor(form);
    } else if (shown.current !== form) {
      // Wait for the responsive candidate before replacing any part of the portrait.
      deadline = window.setTimeout(markFailure, PORTRAIT_WAIT_MS);
      void portrait.decode().then(
        () => {
          if (!isCurrent()) return;
          clearDeadline();
          setUnavailable(null);
          if (shown.current === form) return;
          const max = portraits.current.max?.currentSrc;
          const ultra = portraits.current.ultra?.currentSrc;
          if (awaitLoad || !canAnimatePortrait() || !max || !ultra) {
            settleArmor(form);
            return;
          }
          active.current = true;
          setActiveAssembly({ max, ultra });
          stopWatching.current = watchMotion();
          stars.current = startUltraStars({
            kind: form === "ultra" ? "gather" : "disperse",
            figure,
            fit: "cover",
            positionY: 0,
            natural: PORTRAIT,
            target: ultra,
            core: [0.52, 0.31],
            swap: () => undefined,
            done: () => {
              stars.current = null;
              if (painted.current) settleArmor(painted.current);
            },
          });
        },
        () => {
          if (!isCurrent()) return;
          if (!portrait.complete) {
            awaitLoad = true;
          } else if (portrait.naturalWidth > 0) {
            clearDeadline();
            settleArmor(form);
          } else {
            markFailure();
          }
        },
      );
    }
    return () => {
      cancelled = true;
      clearDeadline();
      stopWatching.current?.();
      stopWatching.current = null;
      portrait.removeEventListener("load", loaded);
      portrait.removeEventListener("error", markFailure);
    };
  }, [form, attempt, settleArmor]);

  return { stage, portraits, displayed, activeAssembly, settleArmor, unavailable };
}
