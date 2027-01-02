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
// the screen): another one shows as a band across the whole width. An episode
// ends on its own ground, mixed 22% into ink.
const PAGES: Record<string, readonly [door: string, end: string]> = {
  "/": [INK, "#04070d"],
  "/world": [INK, "#03060d"],
  "/rexonance-saga": [INK, "#06070b"],
  "/world/ep/01": ["#0e0915", "#070810"],
  "/world/ep/02": ["#5b2722", "#180f13"],
  "/world/ep/03": ["#3f1025", "#120a14"],
  "/world/ep/04": ["#1f1c21", "#0b0c13"],
  "/world/ep/05": ["#5b5a64", "#181a22"],
  "/world/ep/06": ["#5b59b3", "#181a33"],
  "/world/ep/07": ["#6d5f65", "#1c1b22"],
  "/world/ep/08-1": ["#463a3b", "#131319"],
  "/dream-chapter": ["#140812", "#140812"],
  "/extreme-saga": ["#141410", "#0c0a05"],
  "/far-from-saga": ["#212269", "#0c1424"],
  "/illusionculum-saga": ["#1d1934", "#17060d"],
  "/meta-unitas-saga": ["#0c151d", "#071014"],
  "/rexonance-saga-s-quasar": ["#060a13", "#060a13"],
  "/ex-saga-driver": ["#01152f", "#01152f"],
  "/gallery": ["#0b0b0c", "#0b0b0c"],
  "/gallery-tours": ["#0b0b0c", "#05080f"],
  "/exhibition": ["#0b0b0c", "#0b0b0c"],
  "/final-stage": ["#0c1424", "#05080f"],
  "/saga-cinema": ["#0a070d", "#131823"],
};

export function pageGround(pathname: string): PageGround {
  const path = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  const person = PEOPLE[path];
  if (person) return { door: person, end: INK };
  const [door, end] = PAGES[path] ?? [INK, INK];
  return { door, end };
}
