import { useCallback, useEffect, useRef, useState } from "react";
import { TELOBOROS_FORMS, type TeloborosForm } from "@/lib/teloboros-artwork";
import { startUltraStars, ultraStarsAllowed } from "./teloboros-ultra";

export const PORTRAIT = { width: 1086, height: 1448 } as const;
export type PortraitSources = Record<TeloborosForm, string>;

export function usePortraitArmor<Stage extends HTMLElement>(form: TeloborosForm, attempt = 0) {
  const [displayed, setDisplayed] = useState<TeloborosForm>(form);
  const [activeAssembly, setActiveAssembly] = useState<PortraitSources | null>(null);
  const [unavailable, setUnavailable] = useState<TeloborosForm | null>(null);
  const shown = useRef<TeloborosForm>(form);
  const active = useRef(false);
  const stage = useRef<Stage>(null);
  const portraits = useRef<Partial<Record<TeloborosForm, HTMLImageElement | null>>>({});

  const settleArmor = useCallback((target: TeloborosForm) => {
    shown.current = target;
    active.current = false;
    setDisplayed(target);
    setActiveAssembly(null);
  }, []);

  useEffect(() => {
    let cancelled = false;
    let stopStars: (() => void) | undefined;
    setUnavailable(null);

    const figure = stage.current;
    const portrait = portraits.current[form];
    if (!figure || !portrait || (shown.current === form && !active.current)) return;

    const canAnimatePortrait = () => {
      if (document.hidden || !ultraStarsAllowed()) return false;
      const bounds = figure.getBoundingClientRect();
      return bounds.bottom > 0 && bounds.top < window.innerHeight;
    };
    const playStars = (target: string) => {
      stopStars = startUltraStars({
        kind: form === "ultra" ? "gather" : "disperse",
        figure,
        fit: "cover",
        positionY: 0,
        natural: PORTRAIT,
        target,
        core: [0.52, 0.31],
        swap: () => undefined,
      });
    };

    if (active.current) {
      if (canAnimatePortrait()) playStars(portraits.current.ultra?.currentSrc || TELOBOROS_FORMS.ultra.portrait);
      else settleArmor(form);
    } else {
      // Wait for the responsive candidate before replacing any part of the portrait.
      void portrait.decode().then(
        () => {
          if (cancelled) return;
          const max = portraits.current.max?.currentSrc;
          const ultra = portraits.current.ultra?.currentSrc;
          if (!canAnimatePortrait() || !max || !ultra) {
            settleArmor(form);
            return;
          }
          active.current = true;
          setActiveAssembly({ max, ultra });
          playStars(ultra);
        },
        () => {
          if (cancelled) return;
          if (portrait.complete && portrait.naturalWidth > 0) settleArmor(form);
          else setUnavailable(form);
        },
      );
    }
    return () => {
      cancelled = true;
      stopStars?.();
    };
  }, [form, attempt, settleArmor]);

  return { stage, portraits, displayed, activeAssembly, settleArmor, unavailable };
}
