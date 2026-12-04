import { useCallback, useEffect, useRef, useState } from "react";
import { TELOBOROS_FORMS, type TeloborosForm } from "@/lib/teloboros-artwork";
import { startUltraStars, ultraStarsAllowed } from "./teloboros-ultra";

export const PORTRAIT = { width: 1086, height: 1448 } as const;

export function usePortraitArmor<Stage extends HTMLElement>(form: TeloborosForm, attempt = 0) {
  const [displayed, setDisplayed] = useState<TeloborosForm>(form);
  const [assembling, setAssembling] = useState<{ form: TeloborosForm; src: string } | null>(null);
  const [unavailable, setUnavailable] = useState<TeloborosForm | null>(null);
  const shown = useRef<TeloborosForm>(form);
  const stage = useRef<Stage>(null);
  const portraits = useRef<Partial<Record<TeloborosForm, HTMLImageElement | null>>>({});

  useEffect(() => {
    let cancelled = false;
    let stopStars: (() => void) | undefined;
    setAssembling(null);
    setUnavailable(null);

    const figure = stage.current;
    const portrait = portraits.current[form];
    if (shown.current === form || !figure || !portrait) return;

    const canAnimatePortrait = () => {
      if (document.hidden || !ultraStarsAllowed()) {
        return false;
      }
      const bounds = figure.getBoundingClientRect();
      return bounds.bottom > 0 && bounds.top < window.innerHeight;
    };
    const finish = () => {
      shown.current = form;
      setDisplayed(form);
    };

    // Both renditions begin loading near the stage. Wait for the actual
    // responsive candidate before covering any of the portrait with it.
    void portrait.decode().then(
      () => {
        if (cancelled) return;
        if (!canAnimatePortrait()) {
          finish();
          return;
        }
        const src = portrait.currentSrc || portrait.src;
        stopStars = startUltraStars({
          kind: form === "ultra" ? "gather" : "disperse",
          figure,
          fit: "cover",
          positionY: 0,
          natural: PORTRAIT,
          target: portraits.current.ultra?.currentSrc || TELOBOROS_FORMS.ultra.portrait,
          core: [0.52, 0.31],
          swap: () => {
            if (cancelled) return;
            if (canAnimatePortrait()) setAssembling({ form, src });
            else finish();
          },
        });
      },
      () => {
        if (cancelled) return;
        if (portrait.complete && portrait.naturalWidth > 0) finish();
        else setUnavailable(form);
      },
    );
    return () => {
      cancelled = true;
      stopStars?.();
    };
  }, [form, attempt]);

  const activeAssembly = assembling?.form === form ? assembling : null;
  const settleArmor = useCallback((target: TeloborosForm) => {
    if (activeAssembly?.form !== target) return;
    shown.current = target;
    setDisplayed(target);
    setAssembling(null);
  }, [activeAssembly]);

  useEffect(() => {
    if (!activeAssembly) return;
    // Commit even if the browser interrupts the 790ms CSS animation.
    const timeout = window.setTimeout(() => settleArmor(activeAssembly.form), 950);
    return () => window.clearTimeout(timeout);
  }, [activeAssembly, settleArmor]);

  return { stage, portraits, displayed, activeAssembly, settleArmor, unavailable };
}
