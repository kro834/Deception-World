import type { CSSProperties } from "react";
import type { GalleryDensity } from "./gallery-display-preferences.ts";

/**
 * The hang of the collection wall.
 *
 * Consecutive works form a group that fills the measure exactly: prints side
 * by side, or a print beside two landscapes stacked on each other. Every print
 * keeps its own aspect ratio, so nothing is cropped, and 001, 002, 003… stays
 * the order on the wall, in the DOM and for the keyboard.
 *
 * The plan is arithmetic on the aspect ratios. It needs no measuring, so the
 * server sends the finished wall. A print's width is a share of the measure
 * plus a constant number of pixels, because gaps and caption rails do not
 * scale. The cards stay direct children of one wrapping flex row: the lower
 * print of a stack is pulled back under the upper one by its own margins.
 */
export type HangWork = { width: number; height: number; id?: string };

/** The wall's one peak, 交差する星剣: it is given a row of its own where the rhythm allows. */
export const GALLERY_PEAK = "g68";

type Wall = {
  /** Measure the plan is judged at, and the narrowest one it serves, in CSS pixels. */
  measure: number;
  narrow: number;
  /** Narrowest print beside others at that narrowest measure. */
  tile: number;
  /** Space between columns and between rows. */
  gap: number;
  row: number;
  /** Preferred print (the side of a square of equal area). */
  size: number;
  /** Comfortable height of a group: above `low`, below `tall`. */
  low: number;
  tall: number;
  /** A group fills the wall up to this height, and only then stops short of it. */
  cap: number;
  /** A landscape may share its row. On a phone that would leave half its scene. */
  shared: boolean;
  /** How much the length of the page counts, and how welcome a stack is. */
  pace: number;
  stack: number;
  /** Most prints in one group, and most columns side by side. */
  most: number;
  columns: number;
};

/** Height of the caption rail under every print. */
export const GALLERY_RAIL = 44;

/**
 * The narrowest print beside others: its rail holds the number, the magnifier,
 * the comment and the heart. Below `snug` at the narrow end of a wall the
 * rail tightens (styles-gallery-wall.css), so a wider print is preferred.
 */
export const GALLERY_TILE = { usual: 100, snug: 120 };

// styles-gallery-wall.css uses the phone wall up to 540px, the tablet's to 1020px.
export const GALLERY_WALLS = {
  phone: { measure: 366, narrow: 288, tile: 108, gap: 12, row: 12, size: 236, low: 150, tall: 480, cap: 720, shared: false, pace: 0.5, stack: 1.2, most: 3, columns: 2 },
  tablet: { measure: 771, narrow: 501, tile: 84, gap: 16, row: 18, size: 340, low: 200, tall: 560, cap: 684, shared: true, pace: 0.3, stack: 0.35, most: 5, columns: 5 },
  desktop: { measure: 1320, narrow: 920, tile: 81, gap: 22, row: 26, size: 430, low: 260, tall: 660, cap: 740, shared: true, pace: 0.3, stack: 0.35, most: 6, columns: 6 },
} satisfies Record<string, Wall>;

export type GalleryWall = keyof typeof GALLERY_WALLS;
const NAMES = Object.keys(GALLERY_WALLS) as GalleryWall[];

/** The reader's 標準・コンパクト・ゆったり: the preferred print and the space around it. */
function wallFor(name: GalleryWall, density: GalleryDensity): Wall {
  const wall = GALLERY_WALLS[name];
  const spaced = (scale: number) => ({
    gap: Math.round(wall.gap * scale),
    row: Math.round(wall.row * scale),
  });
  if (density === "compact")
    return {
      ...wall,
      ...spaced(0.7),
      size: wall.size * 0.62,
      low: wall.low * 0.55,
      tall: wall.tall * 0.66,
    };
  if (density === "spacious")
    // A spacious phone shows one work at a time.
    return {
      ...wall,
      ...spaced(1.5),
      size: wall.size * 1.6,
      tall: wall.tall * 1.12,
      cap: wall.cap * 1.06,
      most: name === "phone" ? 1 : wall.most,
    };
  return wall;
}

/** The gaps of every wall, for the grid itself. */
export function galleryHangGaps(density: GalleryDensity): CSSProperties {
  return Object.fromEntries(
    NAMES.flatMap((name) => {
      const { gap, row } = wallFor(name, density);
      return [
        [`--hang-${name}-gap`, `${gap}px`],
        [`--hang-${name}-row`, `${row}px`],
      ];
    }),
  );
}

/** Number of works in each column: [1, 2] is one print beside a stack. */
type Shape = number[];

function shapesOf(count: number): Shape[] {
  if (count === 0) return [[]];
  const single = shapesOf(count - 1).map((rest) => [1, ...rest]);
  return count > 1 ? [...single, ...shapesOf(count - 2).map((rest) => [2, ...rest])] : single;
}
// Two stacked prints with nothing beside them are simply two rows.
const SHAPES: Shape[][] = Array.from({ length: 7 }, (_, count) =>
  count ? shapesOf(count).filter((shape) => shape.length > 1 || shape[0] === 1) : [],
);

export type HangGroup = { start: number; end: number; shape: Shape; height: number };

const ratioOf = (work: HangWork) => Number((work.width / work.height).toFixed(3));

/**
 * Widths that bring every column of a group to one height. A column of prints
 * with ratios r is `width * Σ(1/r)` tall, plus a rail and a row gap inside a
 * stack, so its width is linear in the measure: `share * measure + shift`.
 *
 * One rule for every group: it fills the wall unless that makes it clearly
 * taller than the cap. Then it stops at the cap, in the middle of the wall.
 */
function solve(ratios: number[], start: number, shape: Shape, wall: Wall) {
  // Half a pixel stays free: sub-pixel rounding must never push the last print
  // of a group onto the next line.
  const spare = (shape.length - 1) * wall.gap + 0.5;
  const inverse: number[] = [];
  const fixed = shape.map((count) => (count === 2 ? GALLERY_RAIL + wall.row : 0));
  let total = 0;
  let pull = 0;
  let at = start;
  for (const [index, count] of shape.entries()) {
    const sum = count === 2 ? 1 / ratios[at] + 1 / ratios[at + 1] : 1 / ratios[at];
    inverse.push(sum);
    total += 1 / sum;
    pull += fixed[index] / sum;
    at += count;
  }
  const height = (wall.measure - spare + pull) / total;
  if (height <= wall.cap * 1.13)
    return {
      height,
      short: false,
      share: inverse.map((sum) => 1 / (total * sum)),
      shift: inverse.map((sum, index) => ((pull - spare) / total - fixed[index]) / sum),
    };
  // Even a scroll of a post keeps room for its rail.
  const least = Math.max(...inverse.map((sum, index) => GALLERY_TILE.usual * sum + fixed[index]));
  const capped = Math.min(height, Math.max(wall.cap, least));
  return {
    height: capped,
    short: true,
    share: inverse.map((sum) => capped / (wall.measure * sum)),
    shift: inverse.map((sum, index) => -fixed[index] / sum),
  };
}

/** What a group costs the wall, or null when it cannot hang there. */
function weigh(works: HangWork[], ratios: number[], start: number, shape: Shape, wall: Wall) {
  const alone = shape.length === 1;
  const last = start + shape.reduce((sum, count) => sum + count, 0) === works.length;
  const { height, share, shift } = solve(ratios, start, shape, wall);
  let cost = (wall.pace * (height + GALLERY_RAIL + wall.row)) / wall.measure;
  // Comfort, then the hole beside a group that stops short. Anything that can
  // hang beside a print is better than blank wall, above all inside the wall.
  if (height > wall.tall) cost += ((height - wall.tall) / (wall.tall / 8)) ** 2;
  if (!alone && height < wall.low) cost += ((wall.low - height) / (wall.low / 8)) ** 2;
  // A welcome, not a rule: forced, it would even out the three densities.
  if (alone && wall.shared && works[start].id === GALLERY_PEAK) cost -= 2.5;
  let painted = (shape.length - 1) * wall.gap;
  let at = start;
  for (const [index, count] of shape.entries()) {
    const width = share[index] * wall.measure + shift[index];
    const least = share[index] * wall.narrow + shift[index];
    if (!alone && (width < GALLERY_TILE.usual || least < wall.tile)) return null;
    if (!alone && least < GALLERY_TILE.snug) cost += ((GALLERY_TILE.snug - least) / 20) ** 2;
    painted += width;
    for (const end = at + count; at < end; at++) {
      const landscape = ratios[at] >= 1.2;
      // A portrait in a stack would be a sliver.
      if (count === 2 && !landscape) return null;
      if (landscape && !alone && !wall.shared) return null;
      const side = Math.log(width / Math.sqrt(ratios[at]) / wall.size);
      // A small print costs more than a large one: the art leads.
      cost += side < 0 ? 2.25 * side * side : side * side;
      // A small upload should not be blown up where another place will do.
      if (width > works[at].width) cost += 1 + 4 * Math.log(width / works[at].width) ** 2;
    }
    if (count === 2) cost -= wall.stack;
  }
  return { height, cost: cost + Math.max(0, 1 - painted / wall.measure) * (last ? 24 : 90) };
}

/** Choose the groups of one wall: the cheapest path through the sequence. */
function plan(works: HangWork[], wall: Wall): HangGroup[] {
  type Step = HangGroup & { total: number; before: Step | null };
  const ratios = works.map(ratioOf);
  const ending: Step[][] = works.map(() => []);
  for (let start = 0; start < works.length; start++) {
    for (let count = 1; count <= wall.most && start + count <= works.length; count++) {
      for (const shape of SHAPES[count]) {
        // The first row is found by its shared top edge when its pictures are
        // requested early, so it holds no stack.
        if (shape.length > wall.columns || (start === 0 && shape.length !== count)) continue;
        const set = weigh(works, ratios, start, shape, wall);
        if (!set) continue;
        let before: Step | null = null;
        let total = set.cost;
        if (start) {
          total = Infinity;
          for (const step of ending[start - 1]) {
            // Rhythm: neighbours should differ in shape and in height.
            const level = step.height / set.height;
            const sum =
              step.total +
              set.cost +
              (step.shape === shape ? 0.3 : 0) +
              (level > 0.87 && level < 1.15 ? 0.22 : 0);
            if (sum < total) [total, before] = [sum, step];
          }
        }
        ending[start + count - 1].push({ start, end: start + count, shape, height: set.height, total, before });
      }
    }
  }
  const groups: HangGroup[] = [];
  let step: Step | null = null;
  for (const last of ending.at(-1) ?? []) if (!step || last.total < step.total) step = last;
  for (; step; step = step.before) groups.unshift(step);
  return groups;
}

export function planGalleryWall(works: HangWork[], name: GalleryWall, density: GalleryDensity) {
  return plan(works, wallFor(name, density));
}

const length = (share: number, shift: number) =>
  `calc(${Number((share * 100).toFixed(3))}% ${shift < 0 ? "-" : "+"} ${Number(Math.abs(shift).toFixed(1))}px)`;

/** The walls on which a print has a row to itself and fills it. */
export function galleryHangAlone(style: CSSProperties): GalleryWall[] {
  return NAMES.filter((name) =>
    String((style as Record<string, unknown>)[`--hang-${name}`]).startsWith("calc(100% "),
  );
}

/** Custom properties for every work: its width on each wall, and its offsets when it hangs lower. */
export function hangGallery(works: HangWork[], density: GalleryDensity): CSSProperties[] {
  const styles: Record<string, string>[] = works.map(() => ({}));
  const ratios = works.map(ratioOf);
  for (const name of NAMES) {
    const wall = wallFor(name, density);
    for (const group of plan(works, wall)) {
      const { share, shift, short } = solve(ratios, group.start, group.shape, wall);
      let at = group.start;
      for (const [index, count] of group.shape.entries()) {
        const part = share[index];
        const rest = shift[index];
        styles[at][`--hang-${name}`] = length(part, rest);
        if (count === 2) {
          const lower = styles[at + 1];
          lower[`--hang-${name}`] = length(part, rest);
          lower[`--hang-${name}-x`] = length(-part, -rest - wall.gap);
          // A public title under the upper print pushes the lower one down by
          // its own height (use-gallery-title-room.ts).
          lower[`--hang-${name}-y`] =
            `calc(${length(part / ratios[at], rest / ratios[at] + GALLERY_RAIL + wall.row)} + var(--hang-title, 0px))`;
        }
        at += count;
      }
      // A group that stops short hangs in the middle, with the blank wall shared
      // between its sides; the next group must not move up beside it.
      if (short) {
        const sum = (values: number[]) => values.reduce((all, value) => all + value, 0);
        const side = length((1 - sum(share)) / 2, (-sum(shift) - (group.shape.length - 1) * wall.gap) / 2);
        styles[group.start][`--hang-${name}-x`] = side;
        if (group.end < works.length) styles[group.end - 1][`--hang-${name}-end`] = side;
      }
    }
  }
  return styles as CSSProperties[];
}

/**
 * The same plan for a page that plans again and again: a print whose place did
 * not change gets its previous object back, so its card does not render anew
 * when posts arrive.
 */
export function createGalleryHanger() {
  let hung = new Map<string, CSSProperties>();
  return (works: HangWork[], density: GalleryDensity) => {
    const next = new Map<string, CSSProperties>();
    const styles = hangGallery(works, density).map((style) => {
      const key = JSON.stringify(style);
      const kept = next.get(key) ?? hung.get(key) ?? style;
      next.set(key, kept);
      return kept;
    });
    hung = next;
    return styles;
  };
}
