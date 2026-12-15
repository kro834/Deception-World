import { withWordBreaks } from "@/lib/name-breaks";
import type { MapNode } from "@/lib/world-map-data";

type LabelPlace = {
  x: number;
  y: number;
  anchor: "start" | "end" | "middle" | "above" | "below";
  lines: string[];
};
type Box = { l: number; t: number; r: number; b: number };
type GraphSize = { width: number; height: number };

// Compact pages keep four neighbours readable in a short landscape viewport too.
export const compactMap = ({ width, height }: GraphSize) => width < 660 || height < 440;

/** A label's words: the archive's name seams, the フォーム seam and hyphens.
 * Each word keeps its trailing space, so joining them gives the title back. */
function labelWords(title: string) {
  return (
    withWordBreaks(title)
      .replace(/フォーム/gu, "\u200bフォーム")
      .replace(/-/g, "-\u200b")
      .match(/[^\s\u200b]+\s*|\s+/gu) ?? []
  );
}

const labelMeasure = (text: string) =>
  Array.from(text.trimEnd()).reduce(
    (total, letter) => total + (letter.charCodeAt(0) < 128 ? 0.675 : 1),
    0,
  );

/** Desktop labels (2026-12-03): one line when the title fits its budget, else
 * the two-line split at a word seam whose longer line is shortest. A title
 * with no seam stays on one line; a word is never split. */
function balancedLabel(title: string, perLine: number) {
  const words = labelWords(title);
  if (words.length < 2 || labelMeasure(title) <= perLine) return [title];
  let best = [title];
  let bestWidth = Infinity;
  for (let cut = 1; cut < words.length; cut += 1) {
    const head = words.slice(0, cut).join("");
    const tail = words.slice(cut).join("");
    if (!head.trim() || !tail.trim()) continue;
    // A Latin name (DECEPTION WORLD) holds together over a shorter line.
    const latinJoin = /[A-Za-z]\s+$/.test(head) && /^[A-Za-z]/.test(tail);
    const width = Math.max(labelMeasure(head), labelMeasure(tail)) + (latinJoin ? 4 : 0);
    if (width <= bestWidth) {
      bestWidth = width;
      best = [head.trimEnd(), tail];
    }
  }
  return best;
}

/** `width` is the graph's width on a phone, or a desktop line's budget in ems. */
export function mapLabel(title: string, width: number, compact: boolean) {
  if (!compact) return balancedLabel(title, width);
  const perLine = Math.max(4, Math.floor((width / 2 - 18) / 15));
  // Wrap at the same name boundaries as the archive; keep record numbers and
  // form suffixes readable at fit scale. Only oversized words need splitting.
  const lines: string[] = [];
  let line = "";
  let used = 0;
  const measure = (word: string) =>
    Array.from(word).reduce((total, letter) => total + (letter.charCodeAt(0) < 128 ? 0.7 : 1), 0);
  for (const word of labelWords(title)) {
    for (const part of measure(word.trimEnd()) <= perLine ? [word] : Array.from(word)) {
      if (line && used + measure(part.trimEnd()) > perLine) {
        lines.push(line);
        line = "";
        used = 0;
      }
      line += part;
      used += measure(part);
    }
  }
  return [...lines, line];
}

// Greedy label placement can leave a few crowded pairs in a dense neighbourhood.
// Move each glyph and its label as one unit, within the viewBox, keeping the
// selected node anchored. This runs only when the composition or size changes.
function separate(points: { x: number; y: number }[], boxes: Box[], bounds: Box) {
  const shift = (index: number, dx: number, dy: number) => {
    if (index === 0) return;
    const box = boxes[index];
    const x = Math.max(bounds.l - box.l, Math.min(bounds.r - box.r, dx));
    const y = Math.max(bounds.t - box.t, Math.min(bounds.b - box.b, dy));
    box.l += x;
    box.r += x;
    box.t += y;
    box.b += y;
    points[index].x += x;
    points[index].y += y;
  };
  for (let i = 1; i < boxes.length; i++) shift(i, 0, 0);
  for (let pass = 0; pass < 12; pass++) {
    let moved = false;
    for (let i = 0; i < boxes.length; i++) {
      const a = boxes[i];
      for (let j = i + 1; j < boxes.length; j++) {
        const b = boxes[j];
        if (a.r <= b.l || b.r <= a.l || a.b <= b.t || b.b <= a.t) continue;
        const x = a.r - b.l < b.r - a.l ? a.r - b.l : a.l - b.r;
        const y = a.b - b.t < b.b - a.t ? a.b - b.t : a.t - b.b;
        const horizontal = Math.abs(x) < Math.abs(y);
        const distance = horizontal ? x : y;
        if (Math.abs(distance) < 0.1) continue;
        // Leave room for nearby pairs to move, then settle to the painted edge.
        const step = distance * (pass < 3 ? 1.15 : 1.01);
        const share = i === 0 ? 0 : step / 2;
        shift(i, horizontal ? -share : 0, horizontal ? 0 : -share);
        shift(j, horizontal ? step - share : 0, horizontal ? 0 : step - share);
        moved = true;
      }
    }
    if (!moved) break;
  }
}

export function layoutWorldMap(nodes: readonly MapNode[], size: GraphSize, isMap: boolean) {
  const compact = compactMap(size);
  const graphWidth = compact ? size.width : 1000;
  const graphHeight = compact ? size.height : 720;
  const unitPx = Math.min(size.width / graphWidth, size.height / graphHeight);
  // SVG's meet scaling leaves unused space to the sides on wide displays.
  const stretch = size.width / unitPx / graphWidth;
  const totalNeighbors = nodes.length - 1;
  const orbitTracks = (
    totalNeighbors > 14
      ? [
          [175, 130],
          [305, 215],
          [425, 292],
        ]
      : totalNeighbors > 7
        ? [
            [215, 155],
            [355, 255],
          ]
        : [[265, 195]]
  ).map(([rx, ry]) => [rx * stretch, ry]);
  const ringCount = orbitTracks.length;
  const angularSlots = Math.max(1, Math.ceil(totalNeighbors / ringCount) * ringCount);

  const points = nodes.map((n, i) => {
    if (i === 0) return { ...n, x: 0, y: 0 };
    const slot = i - 1;
    if (compact) {
      const bottom = slot >= 2;
      const centered = (slot === 0 && totalNeighbors === 1) || (slot === 2 && totalNeighbors === 3);
      return {
        ...n,
        x: centered ? 0 : (slot % 2 === 0 ? -1 : 1) * graphWidth * 0.25,
        y: bottom ? graphHeight * 0.28 : -graphHeight * 0.34,
      };
    }
    const angle = (slot / angularSlots) * Math.PI * 2 - Math.PI / 2;
    const tier = slot % ringCount;
    const [rx, ry] = orbitTracks[tier];
    return {
      ...n,
      x: Number((Math.cos(angle) * rx).toFixed(3)),
      y: Number((Math.sin(angle) * ry).toFixed(3)),
    };
  });

  const labelPx = (chosen: boolean) => (chosen ? 17 : 12.25) / unitPx;
  const labelPlan = (() => {
    if (compact || !isMap) return new Map<string, LabelPlace>();
    const halfWidth = size.width / unitPx / 2;
    const halfHeight = size.height / unitPx / 2;
    const viewport = { l: -halfWidth, t: -halfHeight, r: halfWidth, b: halfHeight };
    const overlap = (p: Box, q: Box) =>
      Math.max(0, Math.min(p.r, q.r) - Math.max(p.l, q.l)) *
      Math.max(0, Math.min(p.b, q.b) - Math.max(p.t, q.t));
    const disc = (x: number, y: number, chosen: boolean): Box => {
      const r = chosen ? 28 : 10;
      return { l: x - r, t: y - r, r: x + r, b: y + r };
    };
    const plan = new Map<string, LabelPlace>();
    const placed = new Map<string, Box>();
    const pending = new Map(points.map((p, i) => [p.id, disc(p.x, p.y, i === 0)]));
    const placeOne = (p: (typeof points)[number], i: number) => {
      const chosen = i === 0;
      const font = labelPx(chosen);
      const step = font * 1.22;
      const gap = (chosen ? 28 : 10) + (chosen ? 9 : 6) / unitPx;
      const own = disc(p.x, p.y, chosen);
      pending.delete(p.id);
      const settings = chosen
        ? [mapLabel(p.title, 11, false)]
        : [mapLabel(p.title, 8.5, false), mapLabel(p.title, 5, false)];
      const length = Math.hypot(p.x, p.y * 1.35) || 1;
      const across = p.x / length;
      const sides: LabelPlace["anchor"][] = chosen
        ? ["middle"]
        : Math.abs(across) >= 0.5
          ? [
              across > 0 ? "start" : "end",
              p.y > 0 ? "below" : "above",
              p.y > 0 ? "above" : "below",
              across > 0 ? "end" : "start",
            ]
          : [
              p.y > 0 ? "below" : "above",
              across >= 0 ? "start" : "end",
              across >= 0 ? "end" : "start",
              p.y > 0 ? "above" : "below",
            ];
      let best: { place: LabelPlace; clipping: number; cost: number; box: Box } | undefined;
      for (const lines of settings) {
        const width = Math.max(...lines.map(labelMeasure)) * font * 1.06;
        const height = (lines.length - 1) * step + font * 1.45;
        const shifts = [0, -0.62, 0.62];
        const tries: [LabelPlace["anchor"], number][] = sides.flatMap((side) =>
          side === "start" || side === "end"
            ? shifts.map((shift): [LabelPlace["anchor"], number] => [side, shift])
            : [
                [side, 0],
                [side, -0.5],
                [side, 0.5],
              ],
        );
        for (const [side, shift] of tries) {
          const below = side === "middle" || side === "below";
          const y = below
            ? gap + font * 0.86
            : side === "above"
              ? -gap - (lines.length - 1) * step - font * 0.22
              : font * 0.34 - ((lines.length - 1) * step) / 2 + shift * (height + 12);
          const x =
            side === "start"
              ? gap
              : side === "end"
                ? -gap
                : below || side === "above"
                  ? shift * width
                  : 0;
          const left = side === "start" ? x : side === "end" ? x - width : x - width / 2;
          const text = {
            l: p.x + left,
            t: p.y + y - font * 1.12,
            r: p.x + left + width,
            b: p.y + y - font * 1.12 + height,
          };
          const pad = 4 / unitPx;
          const paintedText = {
            l: text.l - pad,
            t: text.t - pad,
            r: text.r + pad,
            b: text.b + pad,
          };
          const clipping =
            (paintedText.r - paintedText.l) * (paintedText.b - paintedText.t) -
            overlap(paintedText, viewport);
          const box = {
            l: Math.min(own.l, text.l) - pad,
            t: Math.min(own.t, text.t) - pad,
            r: Math.max(own.r, text.r) + pad,
            b: Math.max(own.b, text.b) + pad,
          };
          let cost = 0;
          for (const [id, other] of placed) if (id !== p.id) cost += overlap(box, other);
          for (const other of pending.values()) cost += overlap(box, other);
          if (!best || clipping < best.clipping || (clipping === best.clipping && cost < best.cost))
            best = { place: { x, y, anchor: side, lines }, clipping, cost, box };
          if (clipping === 0 && cost === 0) break;
        }
        if (best?.clipping === 0 && best.cost === 0) break;
      }
      if (best) {
        plan.set(p.id, best.place);
        placed.set(p.id, best.box);
      }
    };
    points.forEach(placeOne);
    for (let round = 0; round < 3; round += 1) points.forEach((p, i) => i > 0 && placeOne(p, i));
    separate(points, [...placed.values()], viewport);
    return plan;
  })();
  return { graphWidth, graphHeight, orbitTracks, points, labelPx, labelPlan };
}
