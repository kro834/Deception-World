import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { isPhoneSafari, keepLineAfterTurn, lineAt } from "../src/lib/keep-line-after-turn.ts";

/** A window whose page is one column of blocks, 100 px each. */
function phone({ ios = true, screen = { width: 390, height: 844 } } = {}) {
  const listeners = new Map();
  const timers = new Map();
  let timer = 0;
  const flags = new Set();
  const view = {
    CSS: { supports: () => ios },
    screen,
    innerWidth: 390,
    innerHeight: 700,
    scrollY: 0,
    visualViewport: { scale: 1 },
    document: {
      documentElement: { matches: (list) => [...flags].some((flag) => list.includes(flag)) },
    },
    getComputedStyle: (element) => ({ position: element.position ?? "static" }),
    addEventListener: (type, call) =>
      listeners.set(type, (listeners.get(type) ?? new Set()).add(call)),
    removeEventListener: (type, call) => listeners.get(type)?.delete(call),
    setTimeout: (call) => (timers.set(++timer, call), timer),
    clearTimeout: (id) => timers.delete(id),
    asked: [],
    scrollTo: ({ top }) => {
      view.asked.push(top);
      if (!view.slow) move(top);
    },
  };
  const move = (y) => {
    if (y === view.scrollY) return;
    view.scrollY = y;
    send("scroll");
  };
  const send = (type) => [...(listeners.get(type) ?? [])].forEach((call) => call({ type }));
  const block = (top, height, extra = {}) => ({
    children: [],
    isConnected: true,
    getBoundingClientRect: () => ({
      top: top - view.scrollY,
      bottom: top + height - view.scrollY,
      width: 300,
    }),
    ...extra,
  });
  const lines = Array.from({ length: 200 }, (_, i) => block(i * 100, 100));
  const page = block(0, 20000, {
    children: [block(0, 20000, { position: "fixed" }), block(0, 20000, { children: lines })],
  });
  const turn = (sideways, y) => {
    [view.innerWidth, view.innerHeight] = sideways ? [844, 390] : [390, 700];
    view.scrollY = y;
    send("resize");
  };
  const listening = () => [...listeners.values()].reduce((sum, set) => sum + set.size, 0);
  return { view, page, lines, move, send, turn, flags, timers, listening };
}

test("the innermost line of the page's own flow is found, never a fixed layer", () => {
  const { view, page, lines } = phone();
  view.scrollY = 3000;
  assert.equal(lineAt(page, 210, view), lines[32]);
});

test("a move Safari makes after the turn is put back, in both directions", () => {
  const { view, page, turn, move } = phone();
  keepLineAfterTurn(page, view);
  turn(true, 8000);
  move(12712);
  assert.equal(view.scrollY, 8000);
  move(7800);
  assert.equal(view.scrollY, 8000);
  turn(false, 9000);
  move(8500);
  assert.equal(view.scrollY, 9000);
});

test("a move reported twice before the correction lands asks for the same place", () => {
  const { view, page, turn, move, send } = phone();
  keepLineAfterTurn(page, view);
  turn(true, 8000);
  view.slow = true;
  move(12712);
  send("scroll");
  assert.deepEqual(view.asked, [8000, 8000]);
});

test("the reader's own scroll wins, and so does the end of the watch", () => {
  for (const type of ["touchstart", "pointerdown", "wheel", "keydown", "hashchange", "popstate"]) {
    const { view, page, turn, move, send, listening } = phone();
    keepLineAfterTurn(page, view);
    turn(true, 8000);
    send(type);
    move(8400);
    assert.equal(view.scrollY, 8400, type);
    assert.equal(listening(), 1, type);
  }
  const { view, page, turn, move, timers, listening } = phone();
  keepLineAfterTurn(page, view);
  turn(true, 8000);
  [...timers.values()].forEach((call) => call());
  move(8400);
  assert.equal(view.scrollY, 8400);
  assert.equal(listening(), 1);
});

test("a resize that is no turn, a pinch zoom and a held page are left alone", () => {
  const plain = phone();
  keepLineAfterTurn(plain.page, plain.view);
  plain.view.innerHeight = 640;
  plain.send("resize");
  plain.move(400);
  assert.equal(plain.view.scrollY, 400);

  const zoomed = phone();
  keepLineAfterTurn(zoomed.page, zoomed.view);
  zoomed.view.visualViewport.scale = 2;
  zoomed.turn(true, 8000);
  zoomed.move(8400);
  assert.equal(zoomed.view.scrollY, 8400);

  for (const flag of [
    "data-loading",
    "data-route-cover",
    "data-route-restoring",
    "data-route-scroll-settling",
    "data-dialog-open",
    "data-side-menu-open",
  ]) {
    const held = phone();
    held.flags.add(flag);
    keepLineAfterTurn(held.page, held.view);
    held.turn(true, 8000);
    held.move(8400);
    assert.equal(held.view.scrollY, 8400, flag);
  }
});

test("a World section landing ends an active turn watch", () => {
  const { view, page, turn, move, flags, listening } = phone();
  keepLineAfterTurn(page, view);
  turn(true, 8000);

  flags.add("data-route-scroll-settling");
  move(8400);
  assert.equal(view.scrollY, 8400);
  assert.equal(listening(), 1);

  flags.delete("data-route-scroll-settling");
  move(8500);
  assert.equal(view.scrollY, 8500);
});

test("only an iPhone's Safari listens, and leaving the page ends it", () => {
  const other = phone({ ios: false });
  keepLineAfterTurn(other.page, other.view);
  assert.equal(other.listening(), 0);
  const tablet = phone({ screen: { width: 744, height: 1133 } });
  assert.equal(isPhoneSafari(tablet.view), false);
  keepLineAfterTurn(tablet.page, tablet.view);
  assert.equal(tablet.listening(), 0);

  const { view, page, turn, listening } = phone();
  const dispose = keepLineAfterTurn(page, view);
  turn(true, 8000);
  dispose();
  assert.equal(listening(), 0);
  assert.doesNotThrow(keepLineAfterTurn(null, view));
});

test("the World page mounts it", () => {
  const home = readFileSync(
    new URL("../src/components/world/world-home.tsx", import.meta.url),
    "utf8",
  );
  assert.match(home, /useEffect\(\(\) => keepLineAfterTurn\(shellRef\.current\), \[\]\)/);
});

test("under reduced motion the World page takes its new size at once", () => {
  const css = readFileSync(new URL("../src/styles-world-wall.css", import.meta.url), "utf8");
  const page = "html:has(.mirage-edition > #top)";
  const all = `:where(${page}, ${page} *)`;
  assert.ok(
    css.includes(`  ${all},\n  ${all}::before,\n  ${all}::after {\n    transition-property: none;`),
  );
});
