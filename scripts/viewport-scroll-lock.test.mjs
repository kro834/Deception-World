import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";

const read = (name) =>
  readFileSync(new URL(`../src/lib/${name}.js`, import.meta.url), "utf8")
    .replace(/^import .*$/gm, "")
    .replace(/^export /gm, "");
const source = `${read("opened-place")}\n${read("viewport-scroll-lock")}`;
function mount() {
  const style = () => ({ overflow: "", overscrollBehavior: "", position: "", top: "", width: "", scrollBehavior: "smooth" });
  const root = { style: style(), dataset: {} };
  const body = { style: style() };
  const win = new EventTarget();
  const positions = [];
  Object.assign(win, { scrollY: 480, scrollX: 0, scrollTo: (position) => positions.push(position) });
  const context = { document: { documentElement: root, body }, window: win };
  runInNewContext(source, context);
  const blocked = (type = "touchmove") => {
    const event = new Event(type, { cancelable: true });
    win.dispatchEvent(event);
    return event.defaultPrevented;
  };
  return { root, body, win, positions, blocked, lock: context.acquireViewportScrollLock };
}

for (const reverse of [false, true]) {
  test(`nested menu/announcement restores once in ${reverse ? "reverse" : "opening"} close order`, () => {
    const ui = mount();
    ui.root.style.overflow = "clip";
    const releases = [ui.lock(), ui.lock()];
    if (reverse) releases.reverse();
    releases[0]();
    releases[0]();
    assert.equal(ui.root.style.overflow, "hidden");
    assert.equal(ui.body.style.overflow, "hidden");
    releases[1]();
    assert.equal(ui.root.style.overflow, "clip");
    assert.equal(ui.body.style.overflow, "");
    assert.equal(ui.positions.length, 0);
  });
}

test("two rail owners retain gesture blocking until the final release", () => {
  const ui = mount();
  const first = ui.lock({ rail: true });
  const second = ui.lock({ rail: true });
  first();
  assert.equal(ui.root.dataset.railLock, "true");
  assert.equal(ui.blocked(), true);
  assert.equal(ui.blocked("wheel"), true);
  second();
  assert.equal(ui.root.dataset.railLock, undefined);
  assert.equal(ui.blocked(), false);
  assert.equal(ui.blocked("wheel"), false);
  assert.equal(ui.root.style.overflow, "");
});

test("releasing a slider inside a modal unlocks inner scrolling, not the background", () => {
  const ui = mount();
  const modal = ui.lock();
  const rail = ui.lock({ rail: true });
  rail();
  assert.equal(ui.blocked(), false);
  assert.equal(ui.root.style.overflow, "hidden");
  modal();
  assert.equal(ui.root.style.overflow, "");
});

test("Dream fixed viewport survives nested owners without intermediate jumps", () => {
  const ui = mount();
  const first = ui.lock();
  const dream = ui.lock({ freezeBody: true });
  const rail = ui.lock({ rail: true });
  dream();
  rail();
  assert.equal(ui.positions.length, 0);
  assert.equal(ui.body.style.position, "fixed");
  first();
  assert.equal(ui.body.style.position, "");
  assert.equal(ui.body.style.top, "");
  assert.equal(ui.positions.length, 1);
  assert.equal(ui.positions[0].top, 480);
  assert.equal(ui.positions[0].behavior, "instant");
  assert.equal(ui.root.style.scrollBehavior, "smooth");
  dream();
  assert.equal(ui.positions.length, 1);
});

test("rotation and width changes cancel capture; toolbar height changes do not", () => {
  const boot = readFileSync(new URL("../src/lib/liquid/boot.js", import.meta.url), "utf8");
  assert.match(boot, /addEventListener\('orientationchange', cancel\)/);
  assert.match(boot, /removeEventListener\('orientationchange', cancel\)/);
  assert.match(boot, /if \(window.innerWidth === viewportWidth\) return/);
  assert.match(boot, /removeEventListener\('resize', handleViewportResize\)/);
});

/** An iPhone's page: rows keep the other way round's height until a style changes. */
function phone({ ios = true } = {}) {
  const ui = mount();
  const page = { left: 0, laidOut: 0 };
  ui.body.style.wordSpacing = "0.1em";
  let laidOutWith = "0.1em";
  Object.defineProperty(ui.body, "offsetHeight", {
    get() {
      const { wordSpacing } = ui.body.style;
      if (wordSpacing !== laidOutWith) { page.laidOut++; page.left = 0; }
      laidOutWith = wordSpacing;
      return 1000 + page.left;
    },
  });
  ui.win.innerWidth = 402;
  ui.win.CSS = { supports: () => ios };
  // Node's own EventTarget does not call capturing listeners first; browsers do.
  const calls = new Map();
  ui.win.addEventListener = (_, call, capture = false) => calls.set(call, capture);
  ui.win.removeEventListener = (_, call) => calls.delete(call);
  const turn = (width) => {
    if (width !== ui.win.innerWidth) page.left = 114;
    ui.win.innerWidth = width;
    for (const first of [true, false])
      for (const [call, capture] of calls) if (capture === first) call();
  };
  return { ...ui, page, turn };
}

test("rows an iPhone leaves behind under a frozen page are laid out again at every turn", () => {
  const ui = phone();
  const measured = [];
  ui.win.addEventListener("resize", () => measured.push(ui.page.left));
  const release = ui.lock({ freezeBody: true });
  ui.turn(874);
  ui.turn(402);
  assert.deepEqual(measured, [0, 0], "before the page measures itself");
  assert.equal(ui.body.style.wordSpacing, "0.1em", "the body's own style is put back");
  const { laidOut } = ui.page;
  ui.turn(402);
  assert.equal(ui.page.laidOut, laidOut, "a keyboard or a toolbar is not a turn");
  release();
  ui.turn(874);
  assert.equal(ui.page.left, 114, "a page in view is the browser's own");
});

test("only an iPhone's or iPad's frozen page is laid out again", () => {
  const other = phone({ ios: false });
  other.lock({ freezeBody: true });
  other.turn(874);
  assert.equal(other.page.laidOut, 0);
  const menu = phone();
  menu.lock();
  menu.turn(874);
  assert.equal(menu.page.laidOut, 0);
});
