import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import { revealDiscussionFeedback } from "../src/components/discussion/discussion-viewport.ts";

const source = readFileSync(new URL("../src/components/discussion/discussion.tsx", import.meta.url), "utf8");
const effect = source.slice(
  source.indexOf("  useEffect(() => {\n    const previous = busyFocus.current;"),
  source.indexOf("  }, [busy, notice]);") + "  }, [busy, notice]);".length,
);
const code = ts.transpileModule(effect, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

function receiptEffect({ focus, originTop = 251, failed = false, hidden = false, keyboard = false, receiptTop = -27 }) {
  const section = {};
  const scroll = [];
  const focused = [];
  let offset = 0;
  const box = (top, height) => ({ top: top - offset, height, bottom: top + height - offset });
  class HTMLElement {
    isConnected = true;
    constructor(name, props = {}) {
      this.name = name;
      Object.assign(this, props);
    }
    focus() {
      focused.push(this.name);
    }
  }
  const field = new HTMLElement("textarea", { getBoundingClientRect: () => box(originTop + 20, 100) });
  const form = { closest: () => form, querySelector: () => field, getBoundingClientRect: () => box(originTop, 235) };
  const submit = new HTMLElement("submit", {
    closest: () => form, disabled: !failed, getBoundingClientRect: () => box(originTop + 172, 44),
  });
  const root = { closest: (selector) => selector === ".discussion-page" ? section : null };
  const result = new HTMLElement("feedback", {
    closest: () => null, getBoundingClientRect: () => box(failed ? 53 : receiptTop, failed ? 68 : 21),
  });
  const body = {};
  const active = { section, body, submit, "other-control": field }[focus] ?? {};
  const document = {
    activeElement: active, hidden, body,
    querySelector: (selector) => selector === "dialog[open]" ? null : ({ getBoundingClientRect: () => ({ bottom: 64 }) }),
  };
  root.ownerDocument = document;
  const ref = (current) => ({ current });
  const previous = { element: keyboard ? submit : form, retry: false, keyboard };
  const context = {
    window: { innerHeight: 375, getComputedStyle: () => ({ scrollMarginTop: "64px" }), scrollBy: ({ top }) => { scroll.push(top); offset += top; } },
    document, HTMLElement, revealDiscussionFeedback: (...args) => revealDiscussionFeedback(...args, context.window), useEffect: (callback) => callback(),
    busy: !failed, notice: failed ? "" : "ok", POST_CONFIRMED: "ok",
    busyFocus: ref(previous), content: ref(root), postSignal: ref({}),
    status: ref(result), errorRetryButton: ref(failed ? { closest: () => result } : null),
    getComputedStyle: () => ({ scrollMarginTop: "64px" }),
  };
  return { active, context, document, focused, scroll, render: () => runInNewContext(code, context) };
}

function notice(options) {
  const receipt = receiptEffect(options);
  receipt.render();
  assert.equal(receipt.document.activeElement, receipt.active);
  return receipt.scroll;
}

test("an inline post receipt clears the fixed header when a touch browser focuses its section", () => {
  for (const focus of ["section", "body"]) {
    assert.deepEqual(notice({ focus }), [-96]);
    assert.deepEqual(notice({ focus, failed: true }), [-16]);
  }
});

test("late inline post feedback does not follow a reader who has moved away", () => {
  assert.deepEqual(notice({ focus: "link" }), []);
  assert.deepEqual(notice({ focus: "section", originTop: 900 }), []);
  assert.deepEqual(notice({ focus: "section", originTop: -250 }), []);
  assert.deepEqual(notice({ focus: "body", hidden: true }), []);
});

test("inserting the error can move the submit button out of view while its form remains visible", () => {
  assert.deepEqual(notice({ focus: "body", originTop: 247, failed: true, keyboard: true }), [-16]);
  assert.deepEqual(notice({ focus: "body", originTop: 900, failed: true, keyboard: true }), []);
});

test("a WebKit keyboard submit can retain its disabled focus while the receipt is revealed", () => {
  const receipt = receiptEffect({ focus: "submit", keyboard: true });
  receipt.render();
  assert.deepEqual(receipt.scroll, [-96]);
  assert.equal(receipt.document.activeElement, receipt.active);
  assert.deepEqual(receipt.focused, []);
  receipt.context.busy = false;
  receipt.render();
  assert.deepEqual(receipt.scroll, [-96]);
  assert.deepEqual(receipt.focused, ["feedback"]);
});

test("completed keyboard posts give remaining disabled submit focus back to the visible form", () => {
  const receipt = receiptEffect({ focus: "submit", keyboard: true, receiptTop: 100 });
  receipt.context.busy = false;
  receipt.render();
  assert.deepEqual(receipt.scroll, []);
  assert.deepEqual(receipt.focused, ["textarea"]);
});

test("another form control focused by the reader does not get replaced with the receipt", () => {
  const receipt = receiptEffect({ focus: "other-control", keyboard: true });
  receipt.render();
  receipt.context.busy = false;
  receipt.render();
  assert.deepEqual(receipt.scroll, []);
  assert.deepEqual(receipt.focused, []);
});
