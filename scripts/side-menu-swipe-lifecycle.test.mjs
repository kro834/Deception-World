import assert from "node:assert/strict";
import { getEventListeners } from "node:events";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { watchSideMenuSwipeLifecycle } from "../src/lib/side-menu-swipe-lifecycle.js";

// Execute the panel's real pointer handlers with explicit input timestamps.
const menuSource = readFileSync(
  new URL("../src/components/world/world-chrome.tsx", import.meta.url),
  "utf8",
);
const menuTree = ts.createSourceFile(
  "world-chrome.tsx", menuSource, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX,
);
const handlerNames = [
  "onPanelPointerDown", "onPanelPointerMove", "onPanelPointerUp", "onPanelPointerCancel",
];
const gestureNames = new Set(["SIDE_MENU_OPEN_SETTLE_MS", "releaseSwipe", ...handlerNames]);
const panelLayer = menuTree.statements.find(
  (statement) => ts.isFunctionDeclaration(statement) && statement.name?.text === "SideMenuLayer",
);
assert.ok(panelLayer?.body, "SideMenuLayer implementation is present");
const gestureDeclarations = [...menuTree.statements, ...panelLayer.body.statements].filter(
  (statement) => ts.isVariableStatement(statement) &&
    statement.declarationList.declarations.some(({ name }) => {
      const identifier = name.getText(menuTree);
      return identifier.startsWith("SIDE_MENU_SWIPE_") || gestureNames.has(identifier);
    }),
);
const compiledGesture = ts.transpileModule(
  gestureDeclarations.map((statement) => statement.getText(menuTree)).join("\n") +
    `\nObject.assign(globalThis, { ${handlerNames.join(", ")} });`,
  { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
).outputText;

function panelGesture() {
  const captures = [];
  const style = { removeProperty(name) { delete this[name]; } };
  const panel = { style, setPointerCapture: (pointerId) => captures.push(pointerId) };
  let closes = 0;
  const context = {
    controlled: true,
    isOpen: true,
    inputTime: (event) => event.timeStamp,
    panelRef: { current: panel },
    sideMenuShownAtRef: { current: 0 },
    sideMenuRestoreFocusRef: { current: true },
    sideMenuQuietReturnRef: { current: false },
    swipeRef: { current: null },
    close: () => closes++,
  };
  runInNewContext(compiledGesture, context);
  const send = (type, ms, x, y = 0, overrides = {}) => context[`onPanelPointer${type}`]({
    type: `pointer${type.toLowerCase()}`,
    pointerType: "touch",
    pointerId: 1,
    isPrimary: true,
    clientX: 60 + x,
    clientY: 240 + y,
    timeStamp: 500 + ms,
    target: panel,
    currentTarget: panel,
    ...overrides,
  });
  send("Down", 0, 0);
  return { send, captures, style, closes: () => closes };
}

test("a right flick after a 600ms hold closes with one or several move events", () => {
  for (const intermediateMove of [false, true]) {
    const f = panelGesture();
    f.send("Move", 600, 20);
    assert.equal(f.style.translate, "20px 0");
    if (intermediateMove) f.send("Move", 615, 35);
    f.send("Up", 630, 50);
    assert.equal(f.closes(), 1, `intermediate move: ${intermediateMove}`);
    assert.equal(f.style.translate, undefined);
  }
});

test("a swipe keeps the distance and speed thresholds", () => {
  for (const { moves, end, closes } of [
    { moves: [[30, 20], [60, 45]], end: [70, 45], closes: 1 },
    { moves: [[120, 20], [225, 60]], end: [350, 73], closes: 1 },
    { moves: [[120, 20], [225, 60]], end: [350, 72], closes: 0 },
    { moves: [[20, 14]], end: [30, 24], closes: 0 },
    { moves: [[30, 16]], end: [70, 35], closes: 0 },
    { moves: [[600, 20]], end: [601, 23], closes: 0 },
    { moves: [[600, 20]], end: [630, 35], closes: 0 },
  ]) {
    const f = panelGesture();
    for (const move of moves) f.send("Move", ...move);
    f.send("Up", ...end);
    assert.equal(f.closes(), closes, JSON.stringify({ moves, end }));
  }
});

test("short releases after the finger stops or reverses do not close", () => {
  for (const { moves, end } of [
    { moves: [[20, 28]], end: [620, 28] },
    { moves: [[20, 28]], end: [620, 55] },
    { moves: [[20, 28], [619, 28]], end: [620, 55] },
    { moves: [[20, 65]], end: [35, 50] },
    { moves: [[20, 65], [30, 50]], end: [35, 50] },
  ]) {
    const f = panelGesture();
    for (const move of moves) f.send("Move", ...move);
    f.send("Up", ...end);
    assert.equal(f.closes(), 0, JSON.stringify({ moves, end }));
    assert.equal(f.style.translate, undefined);
    assert.equal(f.style.transition, undefined);
  }
});

test("a few pixels of jitter after reversing or pausing do not borrow an earlier drag", () => {
  for (const [moves, end, expected] of [
    [[[20, 65], [30, 47]], [32, 49], 0],
    [[[20, 40], [600, 41]], [602, 43], 0],
    [[[20, 65], [30, 35]], [60, 55], 1],
    [[[20, 40], [600, 41]], [632, 63], 1],
  ]) {
    const f = panelGesture();
    for (const move of moves) f.send("Move", ...move);
    f.send("Up", ...end);
    assert.equal(f.closes(), expected, JSON.stringify({ moves, end }));
  }
});

test("vertical scroll and leftward starts never activate the panel drag", () => {
  for (const firstMove of [[20, 2, 20], [20, -20, 1]]) {
    const f = panelGesture();
    f.send("Move", ...firstMove);
    f.send("Move", 40, 65, 20);
    f.send("Up", 50, 80, 20);
    assert.deepEqual(f.captures, []);
    assert.equal(f.style.translate, undefined);
    assert.equal(f.closes(), 0);
  }
});

test("a drag that ends mostly vertical releases the panel without closing it", () => {
  for (const [ms, x] of [[40, 45], [200, 80]]) {
    const f = panelGesture();
    f.send("Move", 20, 25, 2);
    assert.equal(f.style.translate, "25px 0");
    f.send("Up", ms, x, 70);
    assert.equal(f.style.translate, undefined);
    assert.equal(f.closes(), 0);
  }
});

test("a panel pointer cancellation releases the drag and ignores the later pointerup", () => {
  const f = panelGesture();
  f.send("Move", 20, 30);
  assert.deepEqual(f.captures, [1]);
  f.send("Cancel", 30, 30, 0, { type: "lostpointercapture", target: {} });
  assert.equal(f.style.translate, "30px 0");
  f.send("Cancel", 40, 30);
  f.send("Up", 50, 80);
  assert.equal(f.style.translate, undefined);
  assert.equal(f.style.transition, undefined);
  assert.equal(f.closes(), 0);
});

function fixture(options) {
  const win = new EventTarget();
  const doc = new EventTarget();
  win.innerWidth = 834;
  win.innerHeight = 900;
  doc.hidden = false;
  let held = true;
  let offset = 65;
  let cancellations = 0;
  const stop = watchSideMenuSwipeLifecycle(
    () => {
      held = false;
      offset = 0;
      cancellations++;
    },
    win,
    doc,
    options,
  );
  return { win, doc, stop, state: () => ({ held, offset, cancellations }) };
}

test("the open menu drops a gesture on a second finger and leaves the next touch alone", () => {
  const f = fixture({ cancelOnAdditionalTouch: true });
  const press = (pointerType, isPrimary) => {
    const event = Object.assign(new Event("pointerdown", { cancelable: true }), {
      pointerType,
      isPrimary,
    });
    f.win.dispatchEvent(event);
    assert.equal(event.defaultPrevented, false);
  };
  press("touch", true);
  press("pen", false);
  press("mouse", false);
  assert.deepEqual(f.state(), { held: true, offset: 65, cancellations: 0 });
  press("touch", false);
  assert.deepEqual(f.state(), { held: false, offset: 0, cancellations: 1 });
  press("touch", true);
  assert.equal(f.state().cancellations, 1);
  f.stop();
  assert.equal(getEventListeners(f.win, "pointerdown").length, 0);
});

test("the closed iPhone edge gesture needs no extra pointer listener", () => {
  const f = fixture();
  assert.equal(getEventListeners(f.win, "pointerdown").length, 0);
  f.stop();
});

test("a captured menu swipe is cancelled on rotation and split-width changes without pointercancel", () => {
  for (const width of [1194, 507, 390]) {
    const f = fixture();
    f.win.innerWidth = width;
    f.win.dispatchEvent(new Event("resize"));
    assert.deepEqual(f.state(), { held: false, offset: 0, cancellations: 1 });
    // A trailing resize from the same rotation must not cancel a new gesture.
    f.win.dispatchEvent(new Event("resize"));
    assert.equal(f.state().cancellations, 1);
    f.stop();
  }
});

test("toolbar-only height changes preserve the swipe but orientation signals cancel it", () => {
  const realignments = [];
  const f = fixture({ onViewportChange: () => realignments.push(f.state()) });
  f.win.innerHeight = 950;
  f.win.dispatchEvent(new Event("resize"));
  f.win.dispatchEvent(new Event("resize"));
  assert.deepEqual(f.state(), { held: true, offset: 65, cancellations: 0 });
  assert.deepEqual(realignments, [f.state()]);
  f.win.dispatchEvent(new Event("orientationchange"));
  assert.equal(f.state().offset, 0);
  assert.equal(realignments.length, 1);
  f.stop();
});

test("a height change that puts the dial beside the rows abandons the old gesture", () => {
  let height = 900;
  const f = fixture({ isSideLayout: () => height <= 560 });
  f.win.innerHeight = height = 560;
  f.win.dispatchEvent(new Event("resize"));
  assert.deepEqual(f.state(), { held: false, offset: 0, cancellations: 1 });
  f.win.innerHeight = height = 530;
  f.win.dispatchEvent(new Event("resize"));
  assert.equal(f.state().cancellations, 1);
  f.stop();
});

test("a change of both dimensions cancels before realignment and notifies once", () => {
  const realignments = [];
  const f = fixture({ onViewportChange: () => realignments.push(f.state()) });
  f.win.innerWidth = 390;
  f.win.innerHeight = 844;
  f.win.dispatchEvent(new Event("resize"));
  f.win.dispatchEvent(new Event("resize"));
  assert.deepEqual(realignments, [{ held: false, offset: 0, cancellations: 1 }]);
  f.stop();
  f.win.innerHeight = 690;
  f.win.dispatchEvent(new Event("resize"));
  assert.equal(realignments.length, 1);
});

test("leaving the app cancels a held swipe and teardown removes every listener", () => {
  for (const type of ["blur", "pagehide", "visibilitychange"]) {
    const f = fixture();
    if (type === "visibilitychange") {
      f.doc.dispatchEvent(new Event(type));
      assert.equal(f.state().cancellations, 0);
      f.doc.hidden = true;
      f.doc.dispatchEvent(new Event(type));
    } else f.win.dispatchEvent(new Event(type));
    assert.equal(f.state().cancellations, 1);
    f.stop();
    const stopped = f.state().cancellations;
    f.win.innerWidth = 390;
    for (const event of ["resize", "orientationchange", "blur", "pagehide"]) {
      f.win.dispatchEvent(new Event(event));
    }
    f.doc.dispatchEvent(new Event("visibilitychange"));
    assert.equal(f.state().cancellations, stopped);
  }
});

test("a separate primary pointer interrupts an active menu swipe, never its own press", () => {
  const f = fixture({ cancelOnAdditionalTouch: true, activePointerId: () => 7 });
  const mouse = (pointerId, button) => f.win.dispatchEvent(Object.assign(new Event("pointerdown"), {
    pointerType: "mouse", pointerId, isPrimary: true, button,
  }));
  mouse(7, 0);
  mouse(1, 2);
  assert.equal(f.state().cancellations, 0);
  mouse(1, 0);
  assert.deepEqual(f.state(), { held: false, offset: 0, cancellations: 1 });
  f.stop();
});
