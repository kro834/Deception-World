import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import ts from "typescript";

const source = readFileSync(new URL("../src/components/discussion/discussion.tsx", import.meta.url), "utf8");
const effect = source.slice(
  source.indexOf("  useEffect(() => {\n    const previous = busyFocus.current;"),
  source.indexOf("  }, [busy, notice]);") + "  }, [busy, notice]);".length,
);
const code = ts.transpileModule(effect, { compilerOptions: { target: ts.ScriptTarget.ES2022 } }).outputText;

function notice({ focus, originTop = 251, failed = false, hidden = false, keyboard = false }) {
  const section = {};
  const scroll = [];
  const box = (top, height) => ({ top, height, bottom: top + height });
  const form = { closest: () => form, getBoundingClientRect: () => box(originTop, 235) };
  const submit = { closest: () => form, getBoundingClientRect: () => box(originTop + 172, 44) };
  const root = { closest: (selector) => selector === ".discussion-page" ? section : null };
  const result = { focus() {}, getBoundingClientRect: () => box(failed ? 53 : -27, failed ? 68 : 21) };
  const body = {};
  const active = focus === "section" ? section : focus === "body" ? body : {};
  const document = {
    activeElement: active, hidden, body,
    querySelector: () => ({ getBoundingClientRect: () => box(0, 64) }),
  };
  const ref = (current) => ({ current });
  const previous = { element: keyboard ? submit : form, retry: false, keyboard };
  runInNewContext(code, {
    window: { innerHeight: 375, scrollBy: ({ top }) => scroll.push(top) },
    document, useEffect: (callback) => callback(),
    busy: !failed, notice: failed ? "" : "ok", POST_CONFIRMED: "ok",
    busyFocus: ref(previous), content: ref(root), postSignal: ref({}),
    status: ref(result), errorRetryButton: ref(failed ? { closest: () => result } : null),
    getComputedStyle: () => ({ scrollMarginTop: "64px" }),
  });
  assert.equal(document.activeElement, active);
  return scroll;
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
