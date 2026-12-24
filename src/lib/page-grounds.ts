/* The colour a page is entered on and the colour it ends on (2026-12-24, the
   site-wide redesign). A way out stands on the ground of the page behind it
   (`door`); the comments under a page stand on that page's last ground
   (`end`). Every page asks for its own ending, so this small table stays
   apart from the plates; scripts/print-plates.test.mjs holds the two together
   (a person's door is the right edge of the portrait, an episode's the left
   edge of its key art). */

export type PageGround = { door: string; end: string };

const INK = "#05080f";

const PEOPLE: Record<string, string> = {
  "/riders/saga": "#f2f2f2",
  "/riders/realm": "#ece7ed",
  "/riders/lore": "#a40402",
  "/riders/vandal": "#ebe7e9",
  "/riders/leddic": "#0a0a0c",
  "/riders/argenome": "#b7b9ba",
  "/riders/over-zeztz": "#a29baa",
  "/riders/cipher": "#784e7a",
  "/managers/zeus": "#e5dfda",
  "/managers/rex-loi": "#4d4344",
  "/managers/opus": "#070612",
  "/managers/shuza": "#29131a",
  "/managers/lejas": "#070707",
  "/managers/reemu": "#3d302d",
  "/characters/dante": "#ece7e9",
  "/characters/luna": "#9d9b8e",
  "/characters/terra": "#deded9",
  "/characters/yoake-mamori": "#9598a4",
};

// The ending is the colour the page really has above its comments (measured on
// the screen): another one shows as a band across the whole width.
const PAGES: Record<string, readonly [door: string, end: string]> = {
  "/": [INK, "#04070d"],
  "/world": [INK, "#03060d"],
  "/rexonance-saga": [INK, "#06070b"],
  "/world/ep/01": ["#0e0915", "#070810"],
  "/world/ep/02": ["#5b2722", "#0b070d"],
  "/world/ep/03": ["#3f1025", "#060c13"],
  "/world/ep/04": ["#1f1c21", "#0b0c13"],
  "/world/ep/05": ["#5b5a64", "#0b070e"],
  "/world/ep/06": ["#5b59b3", "#0b0b0d"],
  "/world/ep/07": ["#6d5f65", "#0b0811"],
  "/dream-chapter": ["#140812", "#140812"],
  "/extreme-saga": ["#141410", "#0c0a05"],
  "/far-from-saga": ["#212269", "#0a0d24"],
  "/illusionculum-saga": ["#1d1934", "#06070b"],
  "/meta-unitas-saga": ["#0c151d", "#071014"],
  "/rexonance-saga-s-quasar": ["#060a13", "#060a13"],
  "/ex-saga-driver": ["#01152f", "#01101f"],
  "/gallery": ["#0b0b0c", "#0b0b0c"],
  "/gallery-tours": ["#0b0b0c", "#070b14"],
  "/exhibition": ["#0b0b0c", "#070b14"],
  "/final-stage": ["#0c1424", "#05080f"],
  "/saga-cinema": ["#0a070d", "#06070c"],
};

export function pageGround(pathname: string): PageGround {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const person = PEOPLE[path];
  if (person) return { door: person, end: INK };
  const [door, end] = PAGES[path] ?? [INK, INK];
  return { door, end };
}
