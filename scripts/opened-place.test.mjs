import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";

const read = (name) =>
  readFileSync(new URL(`../src/lib/${name}.js`, import.meta.url), "utf8")
    .replace(/^import .*$/gm, "")
    .replace(/^export /gm, "");
const source = `${read("opened-place")}\n${read("viewport-scroll-lock")}\nthis.held = holdsOpenedPlace; this.lock = acquireViewportScrollLock;`;

const UPRIGHT = [402, 714];
const SIDEWAYS = [874, 292];

/** A page whose parts stand at other heights once the phone is turned. */
function phone() {
  const style = () => ({ position: "", scrollBehavior: "smooth" });
  const body = { style: style(), matches: () => false };
  const win = { innerWidth: UPRIGHT[0], innerHeight: UPRIGHT[1], scrollX: 0, scrollY: 0 };
  const calls = [];
  const on = (type, call, options) =>
    calls.push({ type, call, capture: options === true || Boolean(options?.capture) });
  const say = (type, event = {}) => {
    for (const first of [true, false])
      for (const { type: heard, call, capture } of [...calls])
        if (heard === type && capture === first) call({ type, ...event });
  };
  const scrolls = [];
  Object.assign(win, {
    addEventListener: on,
    removeEventListener: (type, call, options) => {
      const capture = options === true || Boolean(options?.capture);
      const at = calls.findIndex((c) => c.type === type && c.call === call && c.capture === capture);
      if (at >= 0) calls.splice(at, 1);
    },
    scrollTo: (to) => {
      scrolls.push(to.top);
      if (body.style.position === "fixed") return;
      win.scrollY = Math.max(0, to.top);
    },
    getComputedStyle: (element) => ({ position: element.position ?? "static" }),
    setTimeout: (call) => ((win.timer = call), 1),
    clearTimeout: () => { win.timer = null; },
    requestAnimationFrame: (call) => ((win.frame = call), 1),
    cancelAnimationFrame: () => { win.frame = null; },
  });
  /** tall and top: [upright, sideways]; a height of 0 is not shown. */
  const part = (top, tall, more = {}) => {
    const now = (pair) => pair[page.width === UPRIGHT[0] ? 0 : 1];
    const element = {
      isConnected: true,
      parentElement: body,
      matches: () => false,
      closest: (selector) => (selector.includes("button") ? element : null),
      contains: (other) => other === element,
      getBoundingClientRect: () => {
        const from = body.style.position === "fixed" ? Number.parseFloat(body.style.top) : -win.scrollY;
        const height = now(tall);
        return { top: height ? now(top) + from : 0, bottom: height ? now(top) + from + height : 0, height, left: 0, width: 44 };
      },
      ...more,
    };
    return element;
  };
  const page = { under: null, over: [], width: UPRIGHT[0] };
  const context = {
    window: win,
    document: {
      documentElement: { style: style(), dataset: {}, get clientWidth() { return page.width; } },
      body,
      elementFromPoint: () => page.under,
      elementsFromPoint: () => page.over,
    },
  };
  runInNewContext(source, context);
  const turn = ([width, height], own = 0) => {
    // A mark left past the edge widens Chrome's window for a moment, not the page.
    Object.assign(win, { innerWidth: Math.max(width, 870), innerHeight: height });
    page.width = width;
    if (own) win.scrollY += own;
    say("resize");
  };
  return {
    win, page, part, turn, say, scrolls, calls,
    top: (element) => element.getBoundingClientRect().top,
    press: (target) => say("click", { target }),
    held: () => context.held(),
    open: () => context.lock({ freezeBody: true }),
  };
}

/** Open at 5000 with the button 300 down the window. */
function opened(more) {
  const ui = phone();
  const button = ui.part([5300, 2600], [44, 44], more);
  ui.page.under = ui.part([5000, 2500], [1000, 600]);
  ui.win.scrollY = 5000;
  ui.press(button);
  return { ...ui, button, close: ui.open() };
}

test("a dialog closed at the width it was opened with puts the page back to the pixel, once", () => {
  const ui = opened();
  ui.close();
  assert.deepEqual(ui.scrolls, [5000]);
  const turned = opened();
  turned.turn(SIDEWAYS);
  turned.turn(UPRIGHT);
  turned.close();
  assert.deepEqual(turned.scrolls, [5000]);
  assert.equal(turned.held(), false);
});

test("closed the other way round, the button that opened it is in the middle of the window", () => {
  const ui = opened();
  ui.turn(SIDEWAYS);
  ui.close();
  assert.equal(ui.top(ui.button), (292 - 44) / 2);
  assert.equal(ui.held(), true, "the router leaves the page there");
});

test("what is taller than the window starts below the page's bar", () => {
  const ui = phone();
  const card = ui.part([5090, 2600], [533, 430]);
  ui.win.scrollY = 5000;
  ui.press(card);
  const close = ui.open();
  ui.turn(SIDEWAYS);
  close();
  assert.equal(ui.top(card), 88);
});

test("without the button, the block being read keeps its line", () => {
  for (const lose of ["gone", "hidden", "fixed", "in a dialog"]) {
    const ui = opened({
      ...(lose === "fixed" && { position: "fixed" }),
      ...(lose === "in a dialog" && { matches: (selector) => selector === "dialog" }),
    });
    if (lose === "gone") ui.button.isConnected = false;
    if (lose === "hidden") ui.button.getBoundingClientRect = () => ({ top: 0, bottom: 0, height: 0 });
    ui.turn(SIDEWAYS);
    ui.close();
    // 285.6 of 1000 px stood above the line, 40% down the window.
    assert.ok(Math.abs(ui.top(ui.page.under) - (292 * 0.4 - 600 * 0.2856)) < 1, lose);
  }
});

test("a comment mark floats beside the page: the picture under it is the place", () => {
  const layer = { contains: (element) => element === mark };
  const ui = phone();
  const mark = ui.part([5640, 5640], [44, 44], {
    closest: (selector) => (selector === ".discussion-mark-layer" ? layer : mark),
  });
  const picture = ui.part([5100, 2400], [600, 400]);
  ui.page.over = [mark, picture];
  ui.win.scrollY = 5000;
  ui.press(mark);
  const close = ui.open();
  ui.turn(SIDEWAYS);
  close();
  const at = (5662 - 5100) / 600;
  assert.ok(Math.abs(ui.top(picture) + 400 * at - 292 * 0.4) < 1);
});

test("with no place to go by, the old position is used", () => {
  const ui = phone();
  ui.win.scrollY = 5000;
  const close = ui.open();
  ui.turn(SIDEWAYS);
  close();
  assert.deepEqual(ui.scrolls, [5000]);
  assert.equal(ui.held(), false);
});

test("turned back before a touch, the button has its first place, also after Safari's own move", () => {
  const ui = opened();
  ui.turn(SIDEWAYS);
  ui.close();
  ui.say("scroll");
  ui.turn(UPRIGHT, 640);
  assert.equal(ui.top(ui.button), 300);
  ui.win.scrollY += 200;
  ui.say("scroll");
  assert.equal(ui.top(ui.button), 300);
  ui.win.timer();
  assert.equal(ui.held(), false);
  ui.win.scrollY += 200;
  ui.say("scroll");
  assert.equal(ui.top(ui.button), 100, "after that the page is the reader's");
});

test("parts above that change height after the turn back do not move the button", () => {
  let grown = 0;
  const ui = opened();
  const box = ui.button.getBoundingClientRect;
  ui.button.getBoundingClientRect = () => {
    const now = box();
    return { ...now, top: now.top + grown, bottom: now.bottom + grown };
  };
  ui.turn(SIDEWAYS);
  ui.close();
  ui.turn(UPRIGHT);
  for (grown of [328, 340]) {
    ui.win.frame();
    assert.equal(ui.top(ui.button), 300);
  }
  ui.win.timer();
  assert.equal(ui.win.frame, null, "no frame is asked for after that");
});

test("a touch, or another part of the page, ends it", () => {
  for (const end of ["pointerdown", "touchstart", "wheel", "keydown", "landing"]) {
    const ui = opened();
    const before = ui.calls.length;
    ui.turn(SIDEWAYS);
    ui.close();
    if (end === "landing") {
      ui.win.scrollY = 9000;
      ui.say("scroll");
    } else ui.say(end);
    assert.equal(ui.held(), false, end);
    const { scrollY } = ui.win;
    ui.turn(UPRIGHT);
    assert.equal(ui.win.scrollY, scrollY, end);
    assert.equal(ui.calls.length, before, "nothing is left listening");
  }
});

test("a second dialog over the first keeps the first one's place", () => {
  const ui = opened();
  ui.press(ui.part([5600, 2700], [44, 44], { matches: (selector) => selector === "dialog" }));
  const inner = ui.open();
  ui.turn(SIDEWAYS);
  ui.close();
  inner();
  assert.equal(ui.top(ui.button), 124);
});
