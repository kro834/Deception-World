import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import vm from "node:vm";

const source = readFileSync(new URL("../public/archive-scroll-stability.js", import.meta.url), "utf8");

function openArchive({ kind = "saga", embeddedFrame = true } = {}) {
  const prefix = kind === "realm" ? "realm--" : "";
  const detail = `#${prefix}saga-detail-title-v5`;
  const comparison = `#${prefix}saga-ratio-title-v5`;
  const origin = "https://archive.test/archive.html";
  const calls = [];
  const listeners = new Map();
  const emit = (type, event) => listeners.get(type)?.(event);
  class HTMLElement {}
  const root = Object.assign(new HTMLElement(), {
    id: `${prefix}saga-forms-performance-v5`,
    querySelector: () => null,
    querySelectorAll: (selector) =>
      selector === ".archive-nav a" ? [{ hash: detail }, { hash: comparison }] : [],
    classList: { contains: () => false, remove: () => {} },
  });
  const target = {
    closest: () => root,
    getBoundingClientRect: () => ({ top: targetTop }),
  };
  let targetTop = 28;
  const documentElement = {
    dataset: { archiveKind: kind, embeddedArchive: "true" },
    style: { removeProperty: () => {} },
  };
  const document = {
    documentElement,
    querySelectorAll: (selector) => selector.includes("saga-forms-performance") ? [root] : [],
    getElementById: (id) => [detail, comparison, "#footnote"].includes("#" + id) ? target : null,
    addEventListener() {},
  };
  const window = {
    scrollY: 7645,
    location: new URL(origin + comparison),
    addEventListener(type, handler) {
      listeners.set(type, handler);
    },
    requestAnimationFrame() {},
    setTimeout() {},
    getComputedStyle: (element) =>
      element === documentElement ? { scrollPaddingTop: "8px" } : { scrollMarginTop: "20px" },
    scrollTo({ top, behavior }) {
      calls.push({ top, behavior });
      window.scrollY = top;
    },
  };
  window.parent = embeddedFrame ? {} : window;
  class MutationObserver {
    observe() {}
  }

  vm.runInNewContext(source, { window, document, HTMLElement, MutationObserver });
  return {
    calls,
    detail,
    scroll(top) {
      window.scrollY = top;
      emit("scroll");
    },
    popstate({ hash = detail, top = 1307, aligned = true } = {}) {
      window.location = new URL(origin + hash);
      window.scrollY = top;
      targetTop = aligned ? 28 : -5600;
      emit("popstate");
    },
    hashchange({ top = 0, hash = window.location.hash } = {}) {
      window.scrollY = top;
      emit("hashchange", { newURL: origin + hash });
    },
  };
}

for (const kind of ["saga", "realm"]) {
  test(`${kind} keeps a native section alignment replaced with the top during history traversal`, () => {
    const archive = openArchive({ kind });
    archive.popstate();
    archive.hashchange();
    assert.deepEqual(archive.calls, [{ top: 1307, behavior: "instant" }]);

    archive.scroll(1782);
    archive.hashchange({ top: 1782 });
    assert.equal(archive.calls.length, 1, "the next user scroll has no pending restoration");
    archive.hashchange();
    assert.equal(archive.calls.length, 1, "the same candidate is never replayed");
  });
}

test("existing nonzero browser restoration and an unchanged outgoing scroll position are retained", () => {
  const native = openArchive();
  native.popstate();
  native.hashchange({ top: 2048 });
  assert.deepEqual(native.calls, []);

  const unchanged = openArchive();
  unchanged.popstate({ top: 7645 });
  unchanged.hashchange();
  assert.deepEqual(unchanged.calls, []);
});

test("direct, stale, unrelated, and unaligned fragment changes never force the scroll", () => {
  const direct = openArchive();
  direct.hashchange();
  assert.deepEqual(direct.calls, []);

  const stale = openArchive();
  stale.popstate();
  stale.hashchange({ hash: "#footnote" });
  stale.hashchange({ hash: stale.detail });
  assert.deepEqual(stale.calls, []);

  const unrelated = openArchive();
  unrelated.popstate({ hash: "#footnote" });
  unrelated.hashchange();
  assert.deepEqual(unrelated.calls, []);

  const unaligned = openArchive();
  unaligned.popstate({ aligned: false });
  unaligned.hashchange();
  assert.deepEqual(unaligned.calls, []);

  const topLevel = openArchive({ embeddedFrame: false });
  topLevel.popstate();
  topLevel.hashchange();
  assert.deepEqual(topLevel.calls, []);
});
