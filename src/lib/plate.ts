import type { CSSProperties } from "react";

/* One of the owner's pictures as the site-wide redesign (2026-12-24) shows it:
   whole, unframed, on the colour of its own edge, or in its own light where
   its ground is painted (`.pk-blend`). The measured pictures are in
   print-plates.ts (people and their riders), episode-plates.ts, film-plates.ts
   (final stage, cinema) and gallery-plates.ts, so a page loads only its own. */

/** The page's ground, and the two inks that words take. */
export const INK = "#05080f";
const LIGHT_TEXT = "#f3f8ff";
const DARK_TEXT = "#0b1220";
/** What WCAG asks of running text. */
const READABLE = 4.5;

/** In % of the picture: left, top, right, bottom. */
export type PlateBox = readonly [x0: number, y0: number, x1: number, y1: number];

export type Plate = {
  /** The ground at each edge: the mean of the outer 4% of the delivered file. */
  edges: { t: string; r: string; b: string; l: string };
  /** Width divided by height. */
  aspect: number;
  /** The widest it may be drawn, in CSS px: 1.5 source pixels each for an upright, 1.2 for a wide one. */
  cap: number;
  /** Head and hair (hat, horns). For crops only: nothing stands on a picture. */
  face?: PlateBox;
  /** A hand that belongs to the pose. */
  hand?: PlateBox;
  /** It stands on a light ground (the top edge's luminance is above 0.4). */
  light: boolean;
};

/** Four colours, from top to foot. */
type Side = readonly [string, string, string, string];

/** A plate with the light along its left and its right side, or one colour four
 * times where the edge is flat. */
export type LitPlate = Plate & { sides: { l: Side; r: Side } };

const channels = (colour: string) => [1, 3, 5].map((at) => parseInt(colour.slice(at, at + 2), 16));

const hex = (values: readonly number[]) =>
  `#${values.map((value) => Math.round(value).toString(16).padStart(2, "0")).join("")}`;

function luminance(colour: string) {
  const [r, g, b] = channels(colour).map((value) =>
    value <= 10 ? value / 3294.6 : ((value / 255 + 0.055) / 1.055) ** 2.4,
  );
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** WCAG contrast of two `#rrggbb` colours. */
export function contrast(one: string, other: string) {
  const [a, b] = [luminance(one), luminance(other)];
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

/** The ink with more contrast on this ground. Between the luminances 0.17 and
 * 0.20 neither reaches 4.5: `wordsOn` and `fieldOn` know the way out. */
export function inkOn(ground: string) {
  return contrast(LIGHT_TEXT, ground) >= contrast(DARK_TEXT, ground) ? LIGHT_TEXT : DARK_TEXT;
}

/** The ground and the ink for words beside a picture: its own ground, or the
 * page's ink where no ink can be read on that. Words on a blended side need one
 * ink for all of it: `wordsOn(...plate(src).sides.r)`. */
export function wordsOn(ground: string, ...more: readonly string[]) {
  const ink = inkOn(ground);
  return [ground, ...more].every((colour) => contrast(ink, colour) >= READABLE)
    ? { ground, ink }
    : { ground: INK, ink: LIGHT_TEXT };
}

/** The props of a `.pk-field` in this colour: `<div className="pk-field"
 * {...fieldOn(plate(src).edges.r)}>`. Words, hairlines and focus rings inside
 * follow; quiet text becomes plain text where it could not be read. */
export function fieldOn(colour: string, style?: CSSProperties) {
  const { ground, ink } = wordsOn(colour);
  const paper = ink === DARK_TEXT;
  const quiet = paper ? "#46546a" : "#a5b5c4";
  return {
    "data-ground": paper ? ("paper" as const) : ("ink" as const),
    style: {
      "--pk-ground": ground,
      "--pk-muted": contrast(quiet, ground) >= READABLE ? quiet : ink,
      ...style,
    } as CSSProperties,
  };
}

/** A plate's measures as CSS variables: `--pl-t`, `--pl-r`, `--pl-b`, `--pl-l`
 * (grounds), `--pl-a` (width divided by height) and `--pl-cap` (px). */
export function plateVariables({ edges, aspect, cap }: Plate) {
  return {
    "--pl-t": edges.t,
    "--pl-r": edges.r,
    "--pl-b": edges.b,
    "--pl-l": edges.l,
    "--pl-a": Math.round(aspect * 1e4) / 1e4,
    "--pl-cap": `${cap}px`,
  } as CSSProperties;
}

/** The same, and the light around the picture for `.pk-blend`: `--pl-l1` to
 * `--pl-l4` and `--pl-r1` to `--pl-r4` from top to foot; each side as colour
 * stops for `linear-gradient(180deg, var(--pl-ls))` as tall as the picture
 * (`--pl-ls`, `--pl-rs`); the middle of the band above it (`--pl-tm`). */
export function blendVariables(plate: LitPlate) {
  const style = plateVariables(plate) as Record<string, string | number>;
  for (const [side, stops] of Object.entries(plate.sides)) {
    stops.forEach((colour, i) => {
      style[`--pl-${side}${i + 1}`] = colour;
    });
    style[`--pl-${side}s`] = stops.map((colour, i) => `${colour} ${i * 25 + 12.5}%`).join();
  }
  const [t, l, r] = [plate.edges.t, plate.sides.l[0], plate.sides.r[0]].map(channels);
  style["--pl-tm"] = hex(t.map((value, i) => (value + l[i] + r[i]) / 3));
  return style as CSSProperties;
}

export function makePlate(
  width: number,
  height: number,
  [t, r, b, l]: readonly string[],
  boxes: readonly number[] = [],
): Plate {
  const box = (from: number) =>
    boxes.length >= from + 4 ? (boxes.slice(from, from + 4) as unknown as PlateBox) : undefined;
  return {
    edges: { t, r, b, l },
    aspect: width / height,
    cap: width > height ? Math.round(width / 1.2) : Math.floor(width / 1.5),
    face: box(0),
    hand: box(4),
    light: luminance(t) > 0.4,
  };
}

/** A picture's name, whichever of its files a page asks for: no folder slash,
 * query, `-delivery`, `-thumb`, width step or extension. */
const nameOf = (src: string) =>
  src
    .replace(/[?#].*$/, "")
    .replace(/^\//, "")
    .replace(/(?:-delivery|-thumb)?(?:-\d{3,4})?\.\w+$/, "");

/** The samples behind an edge's colour: a digit (0 to z) a channel, in steps
 * that are finer in the dark, for each quarter of the height. */
const sideOf = (edge: string) =>
  (edge
    .slice(7)
    .match(/.../g)
    ?.map((stop) => hex([...stop].map((digit) => 255 * (parseInt(digit, 36) / 35) ** 1.4))) ??
    Array<string>(4).fill(edge)) as unknown as Side;

const litPlate = (
  width: number,
  height: number,
  edges: readonly string[],
  boxes?: readonly number[],
): LitPlate => ({
  ...makePlate(
    width,
    height,
    edges.map((edge) => edge.slice(0, 7)),
    boxes,
  ),
  sides: { l: sideOf(edges[3]), r: sideOf(edges[1]) },
});

/** Reads a table of `file WIDTHxHEIGHT top right bottom left [face] [hand]`.
 * A top of `=` is the left edge's ground: white marks stand in that band. A
 * right or left edge that is not flat carries four samples (`sideOf`). */
export function platesOf(rows: string) {
  let plates: Map<string, LitPlate> | undefined;
  return (src: string): LitPlate => {
    plates ??= new Map(
      rows
        .trim()
        .split("\n")
        .map((row) => {
          const [file, size, top, r, b, l, ...boxes] = row.trim().split(" ");
          const [width, height] = size.split("x").map(Number);
          const edges = [top === "=" ? l : top, r, b, l].map((hex) => `#${hex}`);
          return [nameOf(file), litPlate(width, height, edges, boxes.map(Number))];
        }),
    );
    const found = plates.get(nameOf(src));
    if (found) return found;
    // A picture from another table, or one nobody has measured yet.
    console.error(`[plates] not measured: ${src}`);
    return litPlate(960, 1280, [INK, INK, INK, INK]);
  };
}
