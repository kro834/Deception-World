import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import * as viewportTools from "../src/components/discussion/discussion-viewport.ts";

const { watchDiscussionViewport } = viewportTools;

function fixture() {
  const values = new Map();
  const frames = new Map();
  let id = 0;
  const styles = {
    setProperty: (name, value) => values.set(name, value),
    removeProperty: (name) => values.delete(name),
  };
  const viewport = Object.assign(new EventTarget(), { height: 740, offsetTop: 0, scale: 1 });
  const view = Object.assign(new EventTarget(), {
    visualViewport: viewport,
    document: { documentElement: { clientHeight: 740 } },
    requestAnimationFrame(callback) {
      frames.set(++id, callback);
      return id;
    },
    cancelAnimationFrame(frame) {
      frames.delete(frame);
    },
  });
  const runFrame = () => {
    const [frame] = frames.keys();
    const callback = frames.get(frame);
    frames.delete(frame);
    callback();
  };
  return { dialog: { style: styles }, viewport, view, values, frames, runFrame };
}

test("the dialog follows the keyboard's visible viewport once per frame and recovers on rotation", () => {
  const { dialog, viewport, view, values, frames, runFrame } = fixture();
  const stop = watchDiscussionViewport(dialog, view);
  assert.equal(values.get("--discussion-viewport-height"), "740px");
  assert.equal(values.get("--discussion-viewport-bottom"), "0px");

  viewport.height = 300;
  viewport.offsetTop = 13;
  viewport.dispatchEvent(new Event("resize"));
  viewport.dispatchEvent(new Event("scroll"));
  assert.equal(frames.size, 1);
  runFrame();
  assert.equal(values.get("--discussion-viewport-height"), "300px");
  assert.equal(values.get("--discussion-viewport-top"), "13px");
  assert.equal(values.get("--discussion-viewport-bottom"), "427px");

  view.document.documentElement.clientHeight = 390;
  viewport.height = 390;
  viewport.offsetTop = 0;
  view.dispatchEvent(new Event("resize"));
  runFrame();
  assert.equal(values.get("--discussion-viewport-height"), "390px");
  assert.equal(values.get("--discussion-viewport-bottom"), "0px");
  stop();
});

test("pinch zoom and dialog close release the viewport overrides", () => {
  const { dialog, viewport, view, values, frames, runFrame } = fixture();
  const stop = watchDiscussionViewport(dialog, view);
  viewport.scale = 1.5;
  viewport.dispatchEvent(new Event("resize"));
  runFrame();
  assert.equal(values.size, 0);
  viewport.scale = 1;
  viewport.dispatchEvent(new Event("resize"));
  runFrame();
  assert.equal(values.size, 3);
  viewport.dispatchEvent(new Event("scroll"));
  assert.equal(frames.size, 1);
  stop();
  assert.equal(values.size, 0);
  assert.equal(frames.size, 0);
  viewport.dispatchEvent(new Event("resize"));
  view.dispatchEvent(new Event("resize"));
  assert.equal(frames.size, 0);
});

test("browsers without VisualViewport use the CSS fallback", () => {
  const { dialog, view, values } = fixture();
  view.visualViewport = null;
  watchDiscussionViewport(dialog, view)();
  assert.equal(values.size, 0);
});

const discussionSource = readFileSync(
  new URL("../src/components/discussion/discussion.tsx", import.meta.url),
  "utf8",
);
function effectSource(start, end) {
  const at = discussionSource.indexOf(start);
  const until = discussionSource.indexOf(end, at + start.length);
  assert.ok(at >= 0 && until > at);
  return ts.transpileModule(discussionSource.slice(at, until), {
    compilerOptions: { target: ts.ScriptTarget.ES2022 },
  }).outputText;
}
const departureEffect = effectSource(
  "  useEffect(() => {\n    if (!busy || !postSignal.current",
  "  useEffect(() => {\n    const previous = busyFocus.current",
);
const feedbackEffect = effectSource(
  "  useEffect(() => {\n    const previous = busyFocus.current",
  "  useEffect(() => {\n    const request = new AbortController();",
);

const receiptText = "コメントを投稿しました。";
function feedbackFixture({ height = 375, alertTop = null, receiptTop = null, modal = false } = {}) {
  let offset = 0;
  const scrolls = [];
  const focuses = [];
  const document = { hidden: false };
  class Element {
    constructor(name, top, bottom, parent, fixed = false) {
      Object.assign(this, {
        name, top, bottom, parent, fixed, left: 16, right: 374,
        isConnected: true, ownerDocument: document, visibility: "visible",
      });
    }
    closest(selector) {
      if (this.name === selector) return this;
      return this.parent?.closest(selector) ?? null;
    }
    getBoundingClientRect() {
      const shift = this.fixed ? 0 : offset + (this.closest("dialog")?.scrollTop ?? 0);
      const { left, right, top, bottom } = this;
      return { left, right, width: right - left, top: top - shift, bottom: bottom - shift, height: bottom - top };
    }
    contains(candidate) {
      return candidate === this || (candidate.parent ? this.contains(candidate.parent) : false);
    }
    focus(options) {
      assert.equal(options.preventScroll, true);
      focuses.push(this.name);
      document.activeElement = this;
    }
  }
  const body = new Element("body", 0, 4100);
  const header = new Element(".manager-topbar", 0, 64, body, true);
  const section = new Element(".discussion-page", 10, 700, body);
  const dialog = modal ? new Element("dialog", 64, 350, body, true) : null;
  if (dialog) {
    const head = new Element(".discussion-dialog-head", 66, 127, dialog, true);
    Object.assign(dialog, {
      open: true, clientTop: 2, clientHeight: 282, clientLeft: 2, clientWidth: 354, scrollTop: 185,
      querySelector: () => head,
    });
  }
  const root = new Element(".discussion-content", 25, 674, dialog ?? section);
  const form = new Element("form", 116, 364, root);
  const input = new Element("textarea", 143, 284, form);
  const submit = new Element("submit", 308, 352, form);
  const alert = new Element("p", alertTop ?? 0, alertTop === null ? 0 : alertTop + 68.375, root);
  const retry = new Element("retry", alert.top + 10, alert.top + 54, alert);
  const receipt = new Element(".discussion-status", receiptTop ?? 0, receiptTop === null ? 0 : receiptTop + 20.271, root);
  Object.assign(form, { querySelector: () => input });
  Object.assign(document, {
    body,
    activeElement: dialog ?? section,
    querySelector(selector) {
      if (selector === ".manager-topbar, .gallery-topbar") return header;
      return selector === "dialog[open]" ? document.openDialog ?? null : null;
    },
  });
  const getComputedStyle = (element) => ({ scrollMarginTop: "88px", visibility: element.visibility });
  const window = Object.assign(new EventTarget(), {
    innerHeight: height,
    visualViewport: null,
    document,
    getComputedStyle,
    scrollBy({ top, behavior }) {
      assert.equal(behavior, "instant");
      scrolls.push(top);
      offset += top;
    },
    scrollTo({ top, behavior }) {
      assert.equal(behavior, "instant");
      assert.equal(top, 0);
      offset = -4100;
    },
  });
  const context = {
    revealDiscussionFeedback: (...args) => viewportTools.revealDiscussionFeedback(...args, window),
    HTMLElement: Element,
    document,
    window,
    getComputedStyle,
    POST_CONFIRMED: receiptText,
    postSignal: { current: {} },
    busyFocus: { current: { element: form, retry: false, keyboard: false } },
    content: { current: root },
    errorRetryButton: { current: alertTop === null ? null : retry },
    status: { current: receipt },
    busy: receiptTop !== null,
    notice: receiptTop === null ? "" : receiptText,
    useEffect: (effect) => effect(),
    useLayoutEffect: (effect) => effect(),
  };
  return {
    context,
    apply: () => runInNewContext(feedbackEffect, context),
    watch: () => runInNewContext(departureEffect, context),
    document,
    window,
    body,
    section,
    dialog,
    form,
    input,
    submit,
    alert,
    retry,
    receipt,
    focuses,
    scrolls,
  };
}

test("WebKit's fallback focus on the inline section still reveals a rejected post", () => {
  const f = feedbackFixture({ alertTop: 52.71875 });
  f.apply();
  assert.ok(f.alert.getBoundingClientRect().top >= 64);
  assert.equal(f.document.activeElement, f.section, "the tap does not move focus to the form");
});

test("WebKit's hidden receipt becomes visible while the follow-up list read is still pending", () => {
  const f = feedbackFixture({ receiptTop: -26.7138671875 });
  f.apply();
  assert.ok(f.receipt.getBoundingClientRect().top >= 64);
  assert.ok(f.receipt.getBoundingClientRect().bottom <= 375);
  assert.equal(f.context.busy, true);
  assert.equal(f.document.activeElement, f.section);
});

test("a refresh error and the receipt both stay readable when they fit together", () => {
  const f = feedbackFixture({ alertTop: 276 });
  f.context.errorRetryButton.current = null;
  f.receipt.top = 302;
  f.receipt.bottom = 322;
  f.context.notice = receiptText;
  f.context.busy = true;
  f.apply();

  f.context.errorRetryButton.current = f.retry;
  f.receipt.top = 382;
  f.receipt.bottom = 402;
  f.context.busy = false;
  f.apply();
  assert.ok(f.alert.getBoundingClientRect().top >= 64);
  assert.ok(f.receipt.getBoundingClientRect().bottom <= 375);
  assert.equal(f.document.activeElement, f.section);
});

test("another focused control and a reader already outside the thread keep their place", () => {
  for (const moved of ["focus", "scroll"]) {
    const f = feedbackFixture({ alertTop: 52 });
    f.document.activeElement = moved === "focus" ? f.input : f.body;
    if (moved === "scroll") f.window.scrollTo({ top: 0, behavior: "instant" });
    f.apply();
    assert.deepEqual(f.scrolls, [], moved);
    assert.deepEqual(f.focuses, [], moved);
  }
});

test("a deliberate manual scroll cancels a waiting post's viewport adjustment", () => {
  const f = feedbackFixture({ receiptTop: -26 });
  f.document.activeElement = f.body;
  const stop = f.watch();
  assert.equal(typeof stop, "function");
  try {
    f.window.dispatchEvent(new Event("wheel"));
    f.apply();
    assert.deepEqual(f.scrolls, []);
    assert.deepEqual(f.focuses, []);
  } finally {
    stop();
  }
});

test("keyboard success returns to a visible field or keeps focus on the receipt", () => {
  for (const height of [375, 844]) {
    const f = feedbackFixture({ height, receiptTop: 92 });
    f.document.activeElement = f.body;
    f.context.busyFocus.current = { element: f.submit, keyboard: true, retry: false };
    f.context.busy = false;
    f.submit.disabled = true;
    f.input.top = 297;
    f.input.bottom = 400;
    f.apply();
    assert.deepEqual(f.focuses, [height === 375 ? ".discussion-status" : "textarea"]);
  }
});

test("keyboard Home still leaves the discussion before the delayed reply", () => {
  const f = feedbackFixture({ receiptTop: -26 });
  f.document.activeElement = f.body;
  const stop = f.watch();
  try {
    const home = new Event("keydown", { cancelable: true });
    Object.defineProperties(home, { key: { value: "Home" }, target: { value: f.body } });
    f.window.dispatchEvent(home);
    assert.equal(home.defaultPrevented, true);
    assert.equal(f.context.busyFocus.current, null);
    f.apply();
    assert.deepEqual(f.scrolls, []);
    assert.deepEqual(f.focuses, []);
  } finally {
    stop();
  }
});

test("a short dialog reveals the result within its scrollport without moving the page", () => {
  const f = feedbackFixture({ receiptTop: 296, modal: true });
  f.window.visualViewport = { height: 226, offsetTop: 55, scale: 1 };
  // A scrollable discussion dialog contains the form below the sticky header.
  f.form.top += 185;
  f.form.bottom += 185;
  f.apply();
  const box = f.receipt.getBoundingClientRect();
  assert.ok(box.top >= 127);
  assert.ok(box.bottom <= 281);
  assert.deepEqual(f.scrolls, []);
  assert.deepEqual(f.focuses, []);
});

function zoomFeedback(f, { offsetTop = 60, offsetLeft = 80, keyboard = true, retry = false } = {}) {
  f.window.visualViewport = { height: 245, width: 215, offsetTop, offsetLeft, scale: 1.5 };
  f.document.activeElement = f.dialog ?? f.body;
  f.context.busyFocus.current = { element: retry ? f.retry : f.submit, keyboard, retry };
  f.context.busy = false;
  f.submit.disabled = true;
  Object.assign(f.input, { left: 90, right: 280 });
  Object.assign(f.retry, { left: 90, right: 190 });
}

test("a keyboard post returns to the visible input at zoom without revealing the offscreen receipt", () => {
  const f = feedbackFixture({ receiptTop: -90 });
  zoomFeedback(f);
  f.context.busy = true;
  f.apply();
  assert.deepEqual(f.focuses, []);
  assert.deepEqual(f.scrolls, []);

  f.context.busy = false;
  f.apply();
  assert.deepEqual(f.focuses, ["textarea"]);
  assert.equal(f.document.activeElement, f.input);
  assert.deepEqual(f.scrolls, []);
  assert.equal(f.receipt.getBoundingClientRect().top, -90);
  assert.equal(f.window.visualViewport.scale, 1.5);
});

test("a zoomed post with an input clipped horizontally returns to a visible retry button", () => {
  const f = feedbackFixture({ alertTop: 115 });
  zoomFeedback(f);
  f.input.left = 55;
  f.apply();
  assert.deepEqual(f.focuses, ["retry"]);
  assert.equal(f.document.activeElement, f.retry);
  assert.deepEqual(f.scrolls, []);
});

test("a zoomed list retry returns to its replacement button after another failure", () => {
  const f = feedbackFixture({ alertTop: 120, receiptTop: 195 });
  zoomFeedback(f, { retry: true });
  f.retry.isConnected = false;
  const Replacement = f.context.HTMLElement;
  const button = new Replacement("replacement", 130, 174, f.alert);
  Object.assign(button, { left: 90, right: 190 });
  f.context.errorRetryButton.current = button;
  f.apply();
  assert.deepEqual(f.focuses, ["replacement"]);
  assert.equal(f.document.activeElement, button);
  assert.deepEqual(f.scrolls, []);
});

test("a zoomed dialog restores visible keyboard focus without scrolling its own content", () => {
  const f = feedbackFixture({ receiptTop: 285, modal: true });
  zoomFeedback(f);
  f.input.top += 185;
  f.input.bottom += 185;
  f.apply();
  assert.deepEqual(f.focuses, ["textarea"]);
  assert.equal(f.document.activeElement, f.input);
  assert.equal(f.dialog.scrollTop, 185);
  assert.deepEqual(f.scrolls, []);
});

test("zoomed feedback leaves focus and viewport alone when the target is hidden or the surface is inactive", () => {
  for (const state of [
    "clipped", "heading overlap", "outside dialog", "hidden", "transparent", "inert",
    "background", "another dialog focused", "dialog closed", "document hidden", "touch",
  ]) {
    const modal = ["outside dialog", "another dialog focused", "dialog closed"].includes(state);
    const f = feedbackFixture({ receiptTop: 20, modal });
    zoomFeedback(f, { keyboard: state !== "touch" });
    if (modal) {
      f.input.top += 185;
      f.input.bottom += 185;
    }
    if (state === "clipped") f.input.right = 310;
    if (state === "heading overlap") f.input.top = 62;
    if (state === "outside dialog") f.dialog.clientWidth = 220;
    if (state === "hidden") f.input.visibility = "hidden";
    if (state === "transparent") f.input.checkVisibility = () => false;
    if (state === "inert") f.form.name = "[inert]";
    if (state === "background") f.document.openDialog = {};
    if (state === "another dialog focused") f.document.activeElement = {};
    if (state === "dialog closed") f.dialog.open = false;
    if (state === "document hidden") f.document.hidden = true;
    f.apply();
    assert.deepEqual(f.focuses, [], state);
    assert.deepEqual(f.scrolls, [], state);
    if (f.dialog) assert.equal(f.dialog.scrollTop, 185, state);
  }
});

test("navigation and touch movement during a zoomed post cancel the pending focus restoration", () => {
  for (const action of ["focusin", "keydown", "touchmove"]) {
    const f = feedbackFixture({ receiptTop: 280 });
    zoomFeedback(f);
    f.context.busy = true;
    const stop = f.watch();
    try {
      const event = new Event(action, { cancelable: true });
      if (action === "keydown") Object.defineProperty(event, "key", { value: "Tab" });
      if (action === "focusin") {
        f.document.activeElement = f.input;
        Object.defineProperty(event, "target", { value: f.input });
      }
      f.window.dispatchEvent(event);
      assert.equal(event.defaultPrevented, false, action);
      assert.equal(f.context.busyFocus.current, null, action);
      f.document.activeElement = f.body;
      f.context.busy = false;
      f.apply();
      assert.deepEqual(f.focuses, [], action);
      assert.deepEqual(f.scrolls, [], action);
    } finally {
      stop();
    }
  }
});
