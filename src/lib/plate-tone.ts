import { contrast, INK, plate } from "./print-plates.ts";

const luminance = (colour: string) => contrast(colour, "#000000") / 20 - 0.05;

/** The tone of a person's stage (`data-plate` on <main>). On a `light` ground
 * the ring's line is dark, on a `half` one only at the light right side. A
 * `black` one is as dark as the page's ink: there the page takes the picture's
 * black, or an edge would part two blacks. */
export function plateTone(src: string) {
  const { light, edges, sides } = plate(src);
  if (light) return "light";
  if (luminance(sides.r[0]) > 0.4) return "half";
  return [edges.r, edges.b].every((side) => contrast(side, INK) < 1.05) ? "black" : undefined;
}

/** The picture is the brightest thing on its field: a ground under words that
 * is neither light (luminance 0.4 and more) nor dark (0.05 and less) is mixed,
 * 55% of it with the page's ink. */
export function quietGround(colour: string) {
  if (luminance(colour) <= 0.05 || luminance(colour) >= 0.4) return colour;
  const channel = (hex: string, at: number) => parseInt(hex.slice(at, at + 2), 16);
  const mixed = [1, 3, 5].map((at) =>
    Math.round(channel(colour, at) * 0.55 + channel(INK, at) * 0.45)
      .toString(16)
      .padStart(2, "0"),
  );
  return `#${mixed.join("")}`;
}
