import { useEffect, useRef, useState, type CSSProperties } from "react";
import { REXONANCE_ENTRY_SUIT_COVER_MS } from "@/lib/rexonance-calls";
import { REXONANCE_FORM_FIGURES, REXONANCE_FORM_PAD } from "@/lib/rexonance-forms";
import {
  REXONANCE_ENTRY_DRIVER,
  type RexonanceSelectedEntryArt,
  type SelectedRexonanceStage,
} from "@/lib/rexonance-entry-art";
import { entryCanonicalTime } from "@/lib/rexonance-ignition.js";
import { PRISM_CLASP, REXONANCE_PRISM_FIGURE, prismBurn } from "@/lib/rexonance-prism-driver.js";
import {
  REXONANCE_SUIT_MARKS,
  REXONANCE_SUIT_SIZE,
  REXONANCE_SUIT_UNDERSUIT,
} from "@/lib/rexonance-suit";

const LAST_FRAME_MS = REXONANCE_ENTRY_SUIT_COVER_MS - 120;
/** MAX's canvas reaches this far above the figure (figure px): its green
 * fire climbs over the head (rexonance-max-blast.js), not cut at the box. */
export const REXONANCE_MAX_ENTRY_HEADROOM = 200;
const LATE_ASSET_MS = 410;
const prismWidth = prismBurn(REXONANCE_SUIT_SIZE).size.width;
const clasp = "polygon(" + PRISM_CLASP.map(([x, y]) =>
  `${100 * x / 1024}% ${100 * y / 1475}%`
).join(", ") + ")";

function entryProgress(elapsed: number) {
  return Math.min(1, entryCanonicalTime(elapsed) / entryCanonicalTime(LAST_FRAME_MS));
}

export function RexonanceSelectedEntry({
  stage,
  motion,
  art,
}: {
  stage: SelectedRexonanceStage;
  motion: boolean;
  art: Promise<RexonanceSelectedEntryArt> | null;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [painted, setPainted] = useState(false);
  const [fallback, setFallback] = useState(false);
  const [missingStill, setMissingStill] = useState(false);
  const pad = REXONANCE_FORM_PAD;
  const { width, height } = REXONANCE_SUIT_SIZE;
  const span = width + pad * 2;
  const headroom = stage === "max" ? REXONANCE_MAX_ENTRY_HEADROOM : 0;
  const tall = height + headroom;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!motion || !canvas || !art) return;
    canvas.width = span;
    canvas.height = tall;
    const context = canvas.getContext("2d");
    if (!context) {
      setFallback(true);
      return;
    }
    let disposed = false;
    let frame = 0;
    let release: (() => void) | undefined;
    const startedAt = performance.now();
    const meter = canvas.closest(".rx-call-sequence")?.querySelector(".rx-call-meter > i");
    const deadline = window.setTimeout(() => setFallback(true), LATE_ASSET_MS);
    void art.then((prepared) => {
      if (disposed || performance.now() - startedAt >= LATE_ASSET_MS) return;
      window.clearTimeout(deadline);
      if (!prepared) {
        setFallback(true);
        return;
      }
      const { wearer, driver, target, standard, renderer } = prepared;
      try {
        const scene = renderer.createRexonanceDirectAssembly(
          canvas.ownerDocument,
          REXONANCE_SUIT_SIZE,
          REXONANCE_SUIT_MARKS.core,
          REXONANCE_FORM_PAD,
          window.matchMedia("(pointer: coarse)").matches,
        );
        release = () => scene.dispose();
        const paint = (now: number) => {
          const meterTime = meter?.getAnimations()[0]?.currentTime;
          const elapsed = typeof meterTime === "number" ? meterTime : now - startedAt;
          const progress = entryProgress(elapsed);
          try {
            context.setTransform(1, 0, 0, 1, 0, 0);
            context.clearRect(0, 0, span, tall);
            context.translate(pad, headroom);
            scene.draw(context, progress, stage, wearer, driver, target, standard, headroom);
          } catch {
            setFallback(true);
            setPainted(false);
            release?.();
            release = undefined;
            return false;
          }
          canvas.dataset.progress = progress.toFixed(4);
          if (progress < 1) frame = requestAnimationFrame(paint);
          return true;
        };
        if (paint(performance.now())) setPainted(true);
      } catch {
        setFallback(true);
      }
    });
    return () => {
      disposed = true;
      window.clearTimeout(deadline);
      cancelAnimationFrame(frame);
      release?.();
      canvas.width = canvas.height = 0;
    };
  }, [art, headroom, motion, pad, span, stage, tall]);

  const still = !motion || fallback;
  const showArmour = still && !missingStill;
  const prism = stage === "max" || stage === "ultra";
  const artWidth = showArmour ? (prism ? prismWidth : span) : width;
  const style = (width: number): CSSProperties => ({
    top: 0,
    left: "50%",
    width: `${(100 * width) / REXONANCE_SUIT_SIZE.width}%`,
    maxWidth: "none",
    height: "100%",
    transform: "translateX(-50%)",
  });
  const imageStyle = style(artWidth);
  return (
    <div className="rx-suit" data-suit="selected">
      <i className="rx-suit-rim is-left" />
      <i className="rx-suit-rim is-right" />
      <i className="rx-suit-heading" />
      <i className="rx-suit-stage">
        <i className="rx-suit-floor" />
      </i>
      <div className="rx-suit-figure">
        {!painted && (
          <>
            <img
              src={showArmour ? REXONANCE_FORM_FIGURES[stage] : REXONANCE_SUIT_UNDERSUIT}
              alt=""
              width={artWidth}
              height={height}
              style={imageStyle}
              onError={showArmour ? () => setMissingStill(true) : undefined}
            />
            {!showArmour && (
              <img
                src={prism ? REXONANCE_PRISM_FIGURE : REXONANCE_ENTRY_DRIVER}
                alt=""
                width={prism ? prismWidth : width}
                height={height}
                style={prism ? { ...style(prismWidth), clipPath: clasp } : imageStyle}
              />
            )}
          </>
        )}
        {motion && (
          <canvas
            ref={canvasRef}
            className="rx-suit-selected-canvas"
            width={span}
            height={tall}
            style={{
              ...style(span),
              // (MAX's reaches above the figure's box: the same scale.)
              top: `${(-100 * headroom) / height}%`,
              height: `${(100 * tall) / height}%`,
              visibility: painted ? "visible" : "hidden",
            }}
          />
        )}
      </div>
    </div>
  );
}
