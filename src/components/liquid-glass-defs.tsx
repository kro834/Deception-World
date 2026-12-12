import { useEffect, useState } from "react";
import {
  BUTTON_STYLE_ATTRIBUTE,
  LENS_MAP_BAR,
  LENS_MAP_CAPSULE,
  LENS_MAP_ROUND,
  LIQUID_LENS_ATTRIBUTE,
  lensSupported,
  liquidButtonsOn,
  watchLiquidPointer,
} from "@/lib/liquid-glass";

const MATERIALIZE_STRENGTH = 0.45;

function lazyWatch(load: () => Promise<(doc: Document) => () => void>) {
  return (doc: Document) => {
    let stopped = false;
    let cleanup: (() => void) | undefined;
    void load().then(
      (watch) => {
        if (!stopped) cleanup = watch(doc);
      },
      () => {
        /* A chunk that fails to load leaves the glass without this layer. */
      },
    );
    return () => {
      stopped = true;
      cleanup?.();
    };
  };
}

const watchLiquidControls = lazyWatch(() =>
  import("@/lib/liquid-glass-controls").then((m) => m.watchLiquidControls),
);
const watchLiquidCurvature = lazyWatch(() =>
  import("@/lib/liquid-glass-curvature").then((m) => m.watchLiquidCurvature),
);
const watchLiquidHold = lazyWatch(() =>
  import("@/lib/liquid-glass-hold").then((m) => m.watchLiquidHold),
);
const watchLiquidLight = lazyWatch(() =>
  import("@/lib/liquid-glass-light").then((m) => m.watchLiquidLight),
);
const watchLiquidTone = lazyWatch(() =>
  import("@/lib/liquid-glass-tone").then((m) => m.watchLiquidTone),
);

/* The red channel is bent a little further than green and blue: a faint
   chromatic fringe at the rim, as a thick lens splits white light. These
   three are the fallbacks: a measured control wears its own shape's filter
   (src/lib/liquid-glass-curvature.ts) through --lg-lens. */
const RED_ONLY = "1 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 0 0 1 0";
const GREEN_BLUE = "0 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 1 0";

function Lens({ id, map, scale }: { id: string; map: string; scale: number }) {
  return (
    <filter
      id={id}
      x="0"
      y="0"
      width="1"
      height="1"
      primitiveUnits="objectBoundingBox"
      colorInterpolationFilters="sRGB"
    >
      <feImage
        href={map}
        x="0"
        y="0"
        width="1"
        height="1"
        preserveAspectRatio="none"
        result="map"
      />
      <feDisplacementMap
        in="SourceGraphic"
        in2="map"
        scale={scale}
        xChannelSelector="R"
        yChannelSelector="G"
        result="bent"
      />
      <feDisplacementMap
        in="SourceGraphic"
        in2="map"
        scale={scale * 1.25}
        xChannelSelector="R"
        yChannelSelector="G"
        result="bentRed"
      />
      <feColorMatrix in="bentRed" type="matrix" values={RED_ONLY} result="red" />
      <feColorMatrix in="bent" type="matrix" values={GREEN_BLUE} result="greenBlue" />
      <feBlend in="red" in2="greenBlue" mode="screen" />
    </filter>
  );
}

/**
 * The liquid glass's SVG lens filters (src/styles-liquid-glass.css), and its
 * pointer light. While the buttons' liquid style is off the filters are an
 * unreferenced, empty 0×0 <svg>, and nothing listens but the option's
 * attribute.
 */
export function LiquidGlassDefs() {
  const [on, setOn] = useState(false);

  useEffect(() => {
    const root = document.documentElement;
    const sync = () => setOn(liquidButtonsOn(document));
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(root, { attributes: true, attributeFilter: [BUTTON_STYLE_ATTRIBUTE] });
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    const transparency = window.matchMedia?.("(prefers-reduced-transparency: reduce)");
    const syncLens = () => {
      const clearer = transparency?.matches;
      if (lensSupported(window) && !clearer) root.setAttribute(LIQUID_LENS_ATTRIBUTE, "");
      else root.removeAttribute(LIQUID_LENS_ATTRIBUTE);
    };
    // The preference may have changed since the head script ran.
    syncLens();
    const stopPointer = watchLiquidPointer(document);
    // The selection controls' pills, bezels and rail chrome
    // (styles-liquid-glass-controls.css).
    const stopControls = watchLiquidControls(document);
    // The long press: the swell and the light diffusing from the finger.
    const stopHold = watchLiquidHold(document);
    // The curvature: each control's own bezel, its lens (Chromium, after
    // the attribute above is set) and its rim light (liquid-glass-curvature.ts).
    let stopCurvature = watchLiquidCurvature(document);
    // Curvature reads the lens flag once when it builds the shape filters.
    // On a live change replace just that watcher, including a pending import.
    const refreshLens = () => {
      const before = root.hasAttribute(LIQUID_LENS_ATTRIBUTE);
      syncLens();
      if (before === root.hasAttribute(LIQUID_LENS_ATTRIBUTE)) return;
      stopCurvature();
      stopCurvature = watchLiquidCurvature(document);
    };
    if (lensSupported(window)) transparency?.addEventListener?.("change", refreshLens);
    // The backdrop under each control: light or dark, busy or plain
    // (liquid-glass-tone.ts), so the glass adapts as Liquid Glass does.
    const stopTone = watchLiquidTone(document);
    // The room's light: the pointer, the scroll and (only where already
    // allowed) the tilt lean it a little (liquid-glass-light.ts).
    const stopLight = watchLiquidLight(document);
    return () => {
      transparency?.removeEventListener?.("change", refreshLens);
      stopLight();
      stopTone();
      stopPointer();
      stopControls();
      stopHold();
      stopCurvature();
      root.removeAttribute(LIQUID_LENS_ATTRIBUTE);
    };
  }, [on]);

  // The filters are rendered from the server on, whatever the option: the
  // head script (BUTTON_STYLE_SCRIPT) marks html[data-liquid-lens] before
  // the first paint, and the lens they name is drawn from that paint, not
  // once this has hydrated. Unreferenced (the option off), they draw
  // nothing; the scripts above still wait for the option.
  return (
    <svg
      className="liquid-glass-defs"
      aria-hidden="true"
      focusable="false"
      width="0"
      height="0"
      style={{
        position: "absolute",
        width: 0,
        height: 0,
        overflow: "hidden",
        pointerEvents: "none",
      }}
    >
      <defs>
        <Lens id="dw-liquid-lens-capsule" map={LENS_MAP_CAPSULE} scale={0.09} />
        <Lens id="dw-liquid-lens-round" map={LENS_MAP_ROUND} scale={0.2} />
        {/* Materialize's stage: the round lens bending less, until the
            control's own shape is measured (MATERIALIZE_STRENGTH). */}
        <Lens id="dw-liquid-lens-round-m" map={LENS_MAP_ROUND} scale={0.2 * MATERIALIZE_STRENGTH} />
        {/* The bars are wide and short: a small scale bends their ends. */}
        <Lens id="dw-liquid-lens-bar" map={LENS_MAP_BAR} scale={0.02} />
      </defs>
    </svg>
  );
}
