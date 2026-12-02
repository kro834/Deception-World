import { useEffect, useRef, useState } from "react";
import type { EntryPlayback } from "@/lib/entry-playback";
import {
  TELOBOROS_ENTRY_ART,
  TELOBOROS_ENTRY_BIT,
  TELOBOROS_ENTRY_END_MS,
  waitForTeloborosEntryArt,
} from "@/lib/teloboros-entry";
import {
  ENTRY_ART_HEIGHT,
  ENTRY_ART_WIDTH,
  createTeloborosEntryPainter,
} from "./teloboros-entry-formation";
import { prepareTeloborosEntryStyle } from "./teloboros-entry-style";

export function TeloborosEntrySequence({
  phase,
  playback,
}: {
  phase: "covering" | "revealing";
  playback: EntryPlayback;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const [styled, setStyled] = useState(false);

  useEffect(() => {
    const root = stage.current;
    const surface = canvas.current;
    if (!root || !surface) return;
    const controller = new AbortController();
    const { signal } = controller;
    const armor = new Image();
    const bit = new Image();
    let frameId = 0;
    let layout: ResizeObserver | undefined;
    const active = () => playback.state === "preparing" || playback.state === "playing";
    if (active()) {
      const style = prepareTeloborosEntryStyle().then((loaded) => {
        if (!signal.aborted && loaded) setStyled(true);
        return loaded;
      });
      void Promise.all([
        style,
        waitForTeloborosEntryArt(armor, TELOBOROS_ENTRY_ART, signal),
        waitForTeloborosEntryArt(bit, TELOBOROS_ENTRY_BIT, signal),
      ]).then(([css, armorReady, bitReady]) => {
        if (signal.aborted || !active()) return;
        if (!css || !armorReady || !bitReady) {
          playback.fail();
          return;
        }
        const context = surface.getContext("2d");
        if (!context) {
          playback.fail();
          return;
        }
        const paint = createTeloborosEntryPainter(context, armor, bit);
        let width = 0;
        let height = 0;
        let elapsed = 0;
        let paintedEnd = false;
        let scale = 1;
        let offsetX = 0;
        let offsetY = 0;

        const draw = () => {
          context.resetTransform();
          context.clearRect(0, 0, surface.width, surface.height);
          context.setTransform(scale, 0, 0, scale, offsetX, offsetY);
          paint(elapsed);
        };
        const resize = () => {
          const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
          width = surface.clientWidth;
          height = surface.clientHeight;
          if (!width || !height) return;
          surface.width = Math.round(width * dpr);
          surface.height = Math.round(height * dpr);
          const portrait = width < 560 && height > 420;
          const figureHeight = Math.min(height * (portrait ? 0.71 : 0.75), 660, width * 1.34);
          const bottom = portrait
            ? Math.max(113, Math.min(height * 0.18, 138))
            : Math.max(56, Math.min(height * 0.13, 113));
          scale = figureHeight / ENTRY_ART_HEIGHT * dpr;
          offsetX = (width * dpr - ENTRY_ART_WIDTH * scale) / 2;
          offsetY = height * dpr - ENTRY_ART_HEIGHT * scale - bottom * dpr;
          draw();
        };

        const frame = (now: number) => {
          if (signal.aborted || !active() || document.hidden) return;
          if (width && height) {
            const elapsedFrame = playback.frame(now);
            if (elapsedFrame === null) return;
            if (elapsedFrame === 0) root.dataset.entryMotion = "playing";
            elapsed = elapsedFrame;
            draw();
            // Leave the completed artwork on a painted frame before releasing
            // the cover. The original image has already held for 590 ms.
            if (paintedEnd) {
              playback.complete();
              return;
            }
            paintedEnd = elapsed >= TELOBOROS_ENTRY_END_MS;
          }
          frameId = window.requestAnimationFrame(frame);
        };

        resize();
        layout = new ResizeObserver(resize);
        layout.observe(surface);
        frameId = window.requestAnimationFrame(frame);
      }).catch(() => {
        if (!signal.aborted && active()) playback.fail();
      });
    }

    return () => {
      controller.abort();
      window.cancelAnimationFrame(frameId);
      layout?.disconnect();
    };
  }, [playback]);

  return (
    <div
      ref={stage}
      className={"tbe-entry is-" + phase}
      aria-hidden="true"
      style={{ position: "absolute", inset: 0, backgroundColor: "#040b16" }}
    >
      <canvas ref={canvas} className="tbe-art" />
      {styled && (
        <>
          <div className="tbe-flow">
            <span className="tbe-origin">自己共鳴</span>
            <span className="tbe-bridge"><i /><small>単方向異相変換</small></span>
            <span className="tbe-approval">APPROVE</span>
          </div>
          <span className="tbe-title"><b>REXONANCE SAGA S-QUASAR</b></span>
          <span className="tbe-preparing">信号照合中</span>
        </>
      )}
    </div>
  );
}
