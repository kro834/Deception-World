import { useEffect, useRef, useState } from "react";
import type { EntryPlayback } from "@/lib/entry-playback";
import {
  TELOBOROS_ENTRY_ART,
  TELOBOROS_ENTRY_BIT,
  TELOBOROS_ENTRY_END_MS,
  waitForTeloborosEntryArt,
} from "@/lib/teloboros-entry";
import { prepareTeloborosEntryStyle } from "./teloboros-entry-style";

type Point = readonly [number, number];
type Plate = {
  seat: Point;
  start: number;
  duration: number;
  turn: number;
  reach: number;
  rim: readonly Point[];
};

const ART_WIDTH = 480;
const ART_HEIGHT = 720;
const WAIST: Point = [240, 295];
const CHEST: Point = [ART_WIDTH * 0.52, ART_HEIGHT * 0.27];

// Trace seams in the delivery image's own coordinates. The travelling outlines
// stay close to each plate. The original image takes over once everything seats.
const PLATES: readonly Plate[] = [
  {
    seat: WAIST, start: 940, duration: 660, turn: 0.7, reach: 91,
    rim: [[162, 276], [215, 273], [234, 278], [257, 275], [305, 276], [318, 310], [276, 317], [253, 323], [220, 327], [202, 315], [162, 316]],
  },
  {
    seat: CHEST, start: 1360, duration: 1050, turn: -1, reach: 166,
    rim: [[182, 124], [200, 122], [216, 135], [240, 142], [262, 134], [279, 120], [306, 125], [327, 160], [315, 183], [304, 228], [287, 261], [276, 278], [250, 282], [224, 281], [196, 277], [178, 239], [167, 198], [156, 161]],
  },
  {
    seat: [129, 249], start: 1710, duration: 1210, turn: -0.88, reach: 192,
    rim: [[94, 85], [158, 93], [191, 123], [186, 146], [183, 174], [164, 197], [155, 226], [145, 255], [158, 279], [146, 323], [144, 347], [153, 373], [147, 391], [127, 408], [107, 398], [98, 379], [99, 348], [99, 323], [89, 298], [90, 266], [100, 237], [111, 209], [119, 181], [95, 190], [61, 211], [53, 185], [68, 161], [91, 146], [110, 133]],
  },
  {
    seat: [350, 247], start: 1810, duration: 1210, turn: 0.88, reach: 192,
    rim: [[375, 87], [361, 130], [389, 148], [407, 175], [408, 197], [385, 193], [365, 181], [369, 218], [379, 247], [388, 273], [386, 306], [376, 335], [375, 355], [383, 369], [379, 390], [354, 405], [336, 399], [327, 383], [329, 357], [335, 333], [322, 298], [323, 271], [331, 248], [321, 227], [315, 204], [302, 183], [291, 155], [294, 125], [327, 99]],
  },
  {
    seat: [186, 483], start: 2010, duration: 1200, turn: -0.75, reach: 169,
    rim: [[220, 306], [242, 316], [242, 458], [218, 434], [213, 478], [215, 516], [205, 559], [201, 603], [186, 644], [196, 694], [171, 719], [105, 719], [107, 678], [130, 632], [137, 592], [135, 557], [134, 518], [140, 477], [143, 438], [148, 391], [154, 352], [169, 316], [204, 309]],
  },
  {
    seat: [291, 483], start: 2120, duration: 1200, turn: 0.75, reach: 169,
    rim: [[240, 316], [266, 305], [298, 312], [316, 329], [330, 375], [338, 422], [337, 457], [342, 497], [336, 542], [342, 586], [346, 633], [365, 683], [374, 713], [371, 719], [293, 719], [281, 694], [289, 647], [279, 609], [273, 565], [267, 518], [263, 484], [259, 435], [239, 463]],
  },
  {
    seat: [239, 84], start: 2710, duration: 1060, turn: -0.66, reach: 135,
    rim: [[182, 0], [295, 0], [298, 91], [284, 115], [275, 128], [259, 139], [240, 146], [218, 139], [197, 128], [189, 104], [179, 64]],
  },
  {
    seat: [87, 338], start: 3020, duration: 1030, turn: -0.83, reach: 158,
    rim: [[111, 96], [128, 130], [95, 145], [69, 166], [64, 189], [97, 192], [112, 201], [99, 230], [87, 267], [87, 302], [98, 329], [96, 368], [100, 400], [152, 401], [130, 474], [127, 609], [47, 621], [13, 497], [13, 242], [27, 123]],
  },
  {
    seat: [392, 287], start: 3120, duration: 1070, turn: 0.8, reach: 157,
    rim: [[298, 10], [431, 0], [464, 77], [453, 167], [411, 190], [396, 167], [365, 131], [381, 87], [329, 88], [299, 120], [286, 100], [296, 60], [309, 39], [298, 10], [450, 189], [470, 324], [462, 453], [435, 573], [374, 621], [349, 570], [350, 464], [335, 408], [376, 401], [385, 361], [379, 338], [391, 305], [391, 274], [380, 233], [365, 203], [369, 186], [397, 198]],
  },
];

const AIRBORNE_BITS = [
  { seat: [97, 56], size: 102, start: 1060, turn: 0 },
  { seat: [155, 70], size: 50, start: 1180, turn: Math.PI },
] as const;

const range = (start: number, end: number, time: number) =>
  Math.max(0, Math.min(1, (time - start) / (end - start)));
const mix = (a: number, b: number, time: number) => a + (b - a) * time;
const ease = (p: number) => p * p * (3 - 2 * p);

function platePath(points: readonly Point[]) {
  const path = new Path2D();
  path.moveTo(...points[0]);
  points.slice(1).forEach(([x, y]) => path.lineTo(x, y));
  path.closePath();
  return path;
}

function helix(rise: number, angle: number, open: number) {
  const theta = angle - rise * 8.7;
  const depth = Math.sin(theta);
  const radius = (94 + 117 * Math.sin(rise * Math.PI)) * open;
  return {
    x: WAIST[0] + Math.cos(theta) * radius,
    y: WAIST[1] + 20 - rise * 255 + depth * radius * 0.22,
    depth,
  };
}

function drawHelices(context: CanvasRenderingContext2D, elapsed: number, foreground: boolean) {
  const charge = ease(range(770, 1580, elapsed));
  const fade = charge * (1 - ease(range(3120, 4140, elapsed)));
  if (fade <= 0) return;
  const head = ease(range(820, 2440, elapsed));
  const tail = Math.max(0, head - 0.84) + 0.52 * range(3120, 4140, elapsed);
  const phase = (elapsed - 770) / 330;
  context.lineCap = "round";

  for (const [strand, hue] of [[0, "#67c6ff"], [Math.PI, "#ff708d"]] as const) {
    const angle = phase + strand;
    context.beginPath();
    let inLayer = false;
    for (let index = 0; index <= 48; index += 1) {
      const rise = mix(tail, head, index / 48);
      const point = helix(rise, angle, charge);
      if ((point.depth >= 0) !== foreground) {
        inLayer = false;
        continue;
      }
      if (inLayer) context.lineTo(point.x, point.y);
      else context.moveTo(point.x, point.y);
      inLayer = true;
    }
    context.strokeStyle = hue;
    context.globalAlpha = fade * (foreground ? 0.17 : 0.10);
    context.lineWidth = foreground ? 7 : 4;
    context.stroke();
    context.globalAlpha = fade * (foreground ? 0.78 : 0.42);
    context.lineWidth = foreground ? 1.5 : 1;
    context.stroke();

    context.fillStyle = hue;
    for (let index = 0; index < 16; index += 1) {
      const position = (index / 16 + elapsed / 970) % 1;
      const point = helix(mix(tail, head, position), angle + (index % 3 - 1) * 0.14, charge);
      if ((point.depth >= 0) !== foreground) continue;
      context.globalAlpha = fade * Math.sin(Math.PI * position) * (foreground ? 0.9 : 0.48);
      context.beginPath();
      context.arc(point.x, point.y, 1.1 + (index % 3) * 0.7, 0, Math.PI * 2);
      context.fill();
    }
  }
  context.globalAlpha = 1;
}

function drawLight(
  context: CanvasRenderingContext2D, [x, y]: Point, radius: number, opacity: number,
) {
  if (opacity <= 0) return;
  const light = context.createRadialGradient(x, y, 0, x, y, radius);
  light.addColorStop(0, "#f0faff");
  light.addColorStop(0.23, "#a4ebff");
  light.addColorStop(0.58, "#297be978");
  light.addColorStop(1, "#155bca00");
  context.globalAlpha = opacity;
  context.fillStyle = light;
  context.fillRect(x - radius, y - radius, radius * 2, radius * 2);
  context.globalAlpha = 1;
}

function paintAssembly(
  context: CanvasRenderingContext2D, armor: HTMLImageElement, bit: HTMLImageElement,
) {
  const masks = PLATES.map((part) => platePath(part.rim));
  const silhouette = document.createElement("canvas");
  silhouette.width = ART_WIDTH;
  silhouette.height = ART_HEIGHT;
  const ink = silhouette.getContext("2d");
  if (ink) {
    ink.drawImage(armor, 0, 0, ART_WIDTH, ART_HEIGHT);
    ink.globalCompositeOperation = "source-in";
    ink.fillStyle = "#20324e";
    ink.fillRect(0, 0, ART_WIDTH, ART_HEIGHT);
  }

  return (elapsed: number) => {
    const joined = ease(range(4050, 4310, elapsed));
    if (joined < 1) {
      drawHelices(context, elapsed, false);
      context.globalAlpha = ease(range(1040, 1740, elapsed)) * (1 - joined) * 0.48;
      context.drawImage(silhouette, 0, 0);
      context.globalAlpha = 1;

      PLATES.forEach((part, index) => {
        const progress = range(part.start, part.start + part.duration, elapsed);
        if (progress <= 0) return;
        const settled = ease(progress);
        const angle = index * 0.54 + part.turn * (progress * 5.65 - 2.6);
        const arc = Math.sin(progress * Math.PI) * part.reach;
        const depth = Math.sin(angle);
        const [x, y] = part.seat;
        const scale = mix(0.24, 1, settled) * (1 + depth * (1 - progress) * 0.24);
        context.save();
        context.globalAlpha = (1 - joined) * ease(range(0, 0.27, progress));
        context.translate(
          mix(WAIST[0], x, settled) + Math.cos(angle) * arc,
          mix(WAIST[1], y, settled) + depth * arc * 0.48 - arc * 0.46,
        );
        context.rotate(part.turn * (1 - progress) * Math.cos(angle) * 0.75);
        context.scale(scale * (1 - (1 - progress) * Math.abs(depth) * 0.42), scale);
        context.translate(-x, -y);
        context.clip(masks[index], "evenodd");
        context.drawImage(armor, 0, 0, ART_WIDTH, ART_HEIGHT);
        context.restore();
      });

      drawHelices(context, elapsed, true);
      for (const item of AIRBORNE_BITS) {
        const fly = range(item.start, item.start + 1760, elapsed);
        if (fly <= 0) continue;
        const orbit = helix(fly * 0.95, fly * 13.2 + item.turn, Math.sin(fly * Math.PI * 0.55));
        const dock = ease(range(0.67, 1, fly));
        const size = item.size * mix(0.18, 1, ease(fly)) * (1 + orbit.depth * (1 - dock) * 0.25);
        context.save();
        context.globalAlpha = (1 - joined) * ease(range(0, 0.18, fly)) * mix(0.75, 1, dock);
        context.translate(mix(orbit.x, item.seat[0], dock), mix(orbit.y, item.seat[1], dock));
        context.rotate((fly * 4.2 + item.turn) * (1 - dock));
        context.drawImage(bit, -size / 2, -size / 2, size, size);
        context.restore();
      }
    }
    if (joined > 0) {
      context.globalAlpha = joined;
      context.drawImage(armor, 0, 0, ART_WIDTH, ART_HEIGHT);
      context.globalAlpha = 1;
    }
    drawLight(context, WAIST, 32, ease(range(750, 1010, elapsed)) *
      (1 - range(1410, 2200, elapsed)) * 0.92);
    drawLight(context, CHEST, 43, ease(range(2260, 2620, elapsed)) *
      (1 - ease(range(3150, 4400, elapsed))) * 0.72);
  };
}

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
        const paint = paintAssembly(context, armor, bit);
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
          scale = figureHeight / ART_HEIGHT * dpr;
          offsetX = (width * dpr - ART_WIDTH * scale) / 2;
          offsetY = height * dpr - ART_HEIGHT * scale - bottom * dpr;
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
          <span className="tbe-title"><b>TELOBOROS SAGA</b></span>
          <span className="tbe-preparing">信号照合中</span>
        </>
      )}
    </div>
  );
}
