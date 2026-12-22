import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import {
  DREAM_READER_STORAGE_KEY,
  mountDreamReader,
  mountDreamReadingVisibility,
  parseDreamReaderHash,
  validateDreamReaderState,
} from "../src/lib/dream-reader-state.js";
import { mountDreamChapterNavigation } from "../src/lib/dream-chapter-navigation.js";
import { DREAM_CASES } from "../src/components/dream-chapter/dream-chapter-data.ts";

const saved = {
  version: 1,
  size: "large",
  spacing: "comfortable",
  bookmark: { caseNo: "5", paragraph: 4 },
};

function visibilitySetup({ width = 320, supported = true } = {}) {
  const attributes = new Map();
  const rootListeners = new Map();
  const docListeners = new Map();
  const windowListeners = new Map();
  const mediaListeners = new Map();
  const viewportListeners = new Map();
  const observers = [];
  const navObservers = [];
  let navBottom = 120;
  const fold = { open: false };
  const paragraph = { closest: () => fold };
  const html = {
    getAttribute: (key) => attributes.get(key) ?? null,
    setAttribute: (key, value) => attributes.set(key, value),
    removeAttribute: (key) => attributes.delete(key),
  };
  const document = {
    documentElement: html,
    hidden: false,
    querySelector: () => ({ getBoundingClientRect: () => ({ bottom: navBottom }) }),
    addEventListener: (key, callback) => docListeners.set(key, callback),
    removeEventListener: (key) => docListeners.delete(key),
  };
  const root = {
    ownerDocument: document,
    contains: (node) => node === paragraph,
    querySelectorAll: () => [paragraph],
    addEventListener: (key, callback) => rootListeners.set(key, callback),
    removeEventListener: (key) => rootListeners.delete(key),
  };
  const media = {
    matches: width <= 760,
    addEventListener: (key, callback) => mediaListeners.set(key, callback),
    removeEventListener: (key) => mediaListeners.delete(key),
  };
  const environment = {
    innerWidth: width,
    innerHeight: 640,
    matchMedia: () => media,
    addEventListener: (key, callback) => windowListeners.set(key, callback),
    removeEventListener: (key) => windowListeners.delete(key),
    visualViewport: {
      addEventListener: (key, callback) => viewportListeners.set(key, callback),
      removeEventListener: (key) => viewportListeners.delete(key),
    },
    IntersectionObserver: supported
      ? class {
          constructor(callback, options) {
            this.callback = callback;
            this.options = options;
            this.observed = [];
            observers.push(this);
          }
          observe(node) {
            this.observed.push(node);
          }
          disconnect() {
            this.disconnected = true;
          }
        }
      : undefined,
    ResizeObserver: class {
      constructor(callback) {
        this.callback = callback;
        navObservers.push(this);
      }
      observe() {}
      disconnect() {
        this.disconnected = true;
      }
    },
  };
  const emit = (visible, height = 24, observer = observers.at(-1)) =>
    observer.callback([
      {
        target: paragraph,
        isIntersecting: visible,
        intersectionRect: { width: 180, height },
      },
    ]);
  return {
    attributes,
    root,
    document,
    environment,
    media,
    fold,
    paragraph,
    emit,
    observers,
    navObservers,
    rootListeners,
    docListeners,
    windowListeners,
    mediaListeners,
    viewportListeners,
    setNavBottom: (value) => {
      navBottom = value;
    },
  };
}

test("small-screen Zeus clearance follows real open-paragraph intersections below the fixed act bar", () => {
  const h = visibilitySetup();
  const dispose = mountDreamReadingVisibility(h.root, h.environment);
  assert.equal(h.observers[0].options.rootMargin, "-120px 0px 0px 0px");
  assert.deepEqual(h.observers[0].observed, [h.paragraph]);
  assert.equal(h.attributes.size, 0);
  h.emit(true);
  assert.equal(h.attributes.size, 0, "a closed fold cannot hide the control");
  h.fold.open = true;
  h.rootListeners.get("toggle")({ target: { matches: () => true } });
  h.emit(true, 0);
  assert.equal(h.attributes.size, 0, "zero-area intersection is not readable content");
  h.emit(true);
  assert.deepEqual([...h.attributes], [["data-dream-reading-active", "true"]]);
  h.emit(false);
  assert.equal(h.attributes.size, 0, "leaving the paragraph restores the control immediately");
  h.emit(true);
  h.fold.open = false;
  h.rootListeners.get("toggle")({ target: { matches: () => true } });
  assert.equal(
    h.attributes.size,
    0,
    "native fold close restores before the next observer delivery",
  );
  dispose();
});

test("Zeus clearance clears on desktop, updates nav clipping and resumes after size changes", () => {
  const h = visibilitySetup({ width: 1024 });
  h.fold.open = true;
  const dispose = mountDreamReadingVisibility(h.root, h.environment);
  assert.equal(h.observers.length, 0, "wide screens never hide Zeus");
  h.media.matches = true;
  h.mediaListeners.get("change")();
  h.emit(true);
  assert.equal(h.attributes.size, 1);
  h.setNavBottom(164);
  h.navObservers[0].callback();
  assert.equal(h.observers.at(-1).options.rootMargin, "-164px 0px 0px 0px");
  h.emit(true);
  h.media.matches = false;
  h.mediaListeners.get("change")();
  assert.equal(h.attributes.size, 0);
  assert.equal(h.observers.at(-1).disconnected, true);
  dispose();
});

test("hidden pages, history departure and route cleanup restore Zeus and reject stale intersections", () => {
  const h = visibilitySetup();
  h.fold.open = true;
  const dispose = mountDreamReadingVisibility(h.root, h.environment);
  h.emit(true);
  const old = h.observers[0];
  h.document.hidden = true;
  h.docListeners.get("visibilitychange")();
  h.emit(true, 24, old);
  assert.equal(h.attributes.size, 0);
  h.document.hidden = false;
  h.docListeners.get("visibilitychange")();
  h.emit(true);
  assert.equal(h.attributes.size, 1);
  h.windowListeners.get("pagehide")();
  assert.equal(h.attributes.size, 0);
  h.windowListeners.get("pageshow")();
  h.emit(true);
  assert.equal(h.attributes.size, 1);
  dispose();
  h.emit(true);
  assert.equal(h.attributes.size, 0);
  assert.equal(
    h.rootListeners.size +
      h.docListeners.size +
      h.windowListeners.size +
      h.mediaListeners.size +
      h.viewportListeners.size,
    0,
  );
  assert.ok(h.observers.every((observer) => observer.disconnected));
  assert.ok(h.navObservers.every((observer) => observer.disconnected));
});

test("without IntersectionObserver the floating control stays available and no reader flag survives", () => {
  const h = visibilitySetup({ supported: false });
  h.attributes.set("data-dream-reading-active", "true");
  const dispose = mountDreamReadingVisibility(h.root, h.environment);
  assert.equal(h.attributes.size, 0);
  assert.equal(h.windowListeners.size + h.rootListeners.size + h.docListeners.size, 0);
  dispose();
});

function setup(value = null, denied = false, store = new Map()) {
  if (value !== null) store.set(DREAM_READER_STORAGE_KEY, value);
  const listeners = new Map();
  const docListeners = new Map();
  const timers = new Map();
  let timerId = 0;
  const writes = [];
  const attributes = new Map();
  const dialogAttributes = new Map();
  const fold = { open: true, dataset: { caseNo: "5" } };
  const paragraphs = [1, 2, 3, 4, 5, 6].map((no) => ({
    id: `dream-case-5-paragraph-${no}`,
    rect: { top: (no - 1) * 240 - 620, bottom: no * 240 - 620 },
    getBoundingClientRect() {
      return this.rect;
    },
    closest: () => fold,
    matches: (selector) => selector === "[data-dream-reading-paragraph]",
    focus() {},
  }));
  const doc = {
    hidden: false,
    documentElement: {
      getAttribute: (name) => dialogAttributes.get(name) ?? null,
      setAttribute: (name, value) => dialogAttributes.set(name, value),
      removeAttribute: (name) => dialogAttributes.delete(name),
    },
    querySelector: () => ({ getBoundingClientRect: () => ({ bottom: 120 }) }),
    getElementById: (id) => paragraphs.find((p) => p.id === id),
    addEventListener: (name, listener, capture) => docListeners.set(name, { listener, capture }),
    removeEventListener: (name, listener, capture) => {
      const entry = docListeners.get(name);
      if (entry?.listener === listener && entry.capture === capture) docListeners.delete(name);
    },
  };
  const root = {
    ownerDocument: doc,
    querySelectorAll: () => paragraphs,
    getAttribute: (name) => attributes.get(name) ?? null,
    setAttribute: (name, value) => attributes.set(name, value),
    removeAttribute: (name) => attributes.delete(name),
  };
  const env = {
    innerHeight: 800,
    location: { hash: "#dream-case-5-paragraph-4" },
    localStorage: {
      getItem: (key) => {
        if (denied) throw Error("denied");
        return store.get(key) ?? null;
      },
      setItem: (key, item) => {
        if (denied) throw Error("denied");
        store.set(key, item);
        writes.push([key, JSON.parse(item)]);
      },
    },
    addEventListener: (name, listener) => listeners.set(name, listener),
    removeEventListener: (name) => listeners.delete(name),
    setTimeout: (callback) => {
      timers.set(++timerId, callback);
      return timerId;
    },
    clearTimeout: (id) => timers.delete(id),
  };
  const states = [];
  const controller = mountDreamReader(root, DREAM_CASES, (s) => states.push(s), env);
  const fire = (name, data = {}) => {
    const entry = docListeners.get(name);
    if (data.bubbles === false && !entry?.capture) return;
    (listeners.get(name) ?? entry?.listener)?.({
      type: name,
      target: { closest: () => null },
      ...data,
    });
  };
  const flush = () => {
    for (const [id, callback] of [...timers]) {
      timers.delete(id);
      callback();
    }
  };
  return {
    root,
    doc,
    env,
    fold,
    paragraphs,
    attributes,
    dialogAttributes,
    controller,
    fire,
    flush,
    writes,
    states,
    listeners,
    docListeners,
    timers,
  };
}

test("versioned storage validates current chapter and paragraph bounds without inventing completion", () => {
  assert.deepEqual(validateDreamReaderState(saved, DREAM_CASES), {
    size: "large",
    spacing: "comfortable",
    bookmark: saved.bookmark,
  });
  const lastParagraph = DREAM_CASES.find(({ no }) => no === "5").paragraphs.length;
  const latestParagraph = { caseNo: "5", paragraph: lastParagraph };
  assert.deepEqual(
    validateDreamReaderState({ ...saved, bookmark: latestParagraph }, DREAM_CASES).bookmark,
    latestParagraph,
    "the updated CASE 5 ending remains bookmarkable",
  );
  for (const bookmark of [
    null,
    {},
    { caseNo: "0", paragraph: 4 },
    { caseNo: "5", paragraph: lastParagraph + 1 },
    { caseNo: "7", paragraph: 1 },
    { caseNo: "5", paragraph: "4" },
    { caseNo: "5", paragraph: -1 },
  ]) {
    assert.equal(validateDreamReaderState({ ...saved, bookmark }, DREAM_CASES).bookmark, null);
  }
  assert.deepEqual(validateDreamReaderState({ ...saved, version: 2 }, DREAM_CASES), {
    size: "standard",
    spacing: "standard",
    bookmark: null,
  });
  assert.equal(parseDreamReaderHash("#dream-case-5-paragraph-4").paragraph, 4);
  assert.deepEqual(parseDreamReaderHash("#dream-case-6-paragraph-1"), { caseNo: "6", paragraph: 1 });
  assert.deepEqual(
    validateDreamReaderState({ ...saved, bookmark: { caseNo: "6", paragraph: 3 } }, DREAM_CASES).bookmark,
    { caseNo: "6", paragraph: 3 },
  );
  for (const hash of [
    "#dream-case-5",
    "#dream-case-7-paragraph-1",
    "#dream-case-0-paragraph-0",
    "#dream-case-0-paragraph-01",
    "#dream-case-5-paragraph-%34",
    "#dream-case-5-paragraph-1000",
  ])
    assert.equal(parseDreamReaderHash(hash), null);
  assert.equal(DREAM_CASES[0].paragraphs.length, 3);
});

test("restoring settings and native fragment arrivals never scroll, open or overwrite a bookmark", () => {
  const h = setup(JSON.stringify(saved));
  assert.equal(h.attributes.get("data-dream-reader-size"), "large");
  assert.equal(h.attributes.get("data-dream-reader-spacing"), "comfortable");
  assert.equal(h.writes.length, 0);
  h.fire("scroll");
  h.flush();
  h.fire("hashchange");
  h.fire("scroll");
  h.flush();
  h.fire("popstate");
  h.fire("scroll");
  h.flush();
  assert.equal(h.writes.length, 0);
  assert.deepEqual(h.states.at(-1).bookmark, saved.bookmark);
  h.controller.dispose();
});

test("quick search cannot turn an old reading gesture into a bookmark at its destination", () => {
  const h = setup();
  h.fire("wheel", { isTrusted: true });
  h.flush();
  const { bookmark } = h.states.at(-1);
  assert.deepEqual(bookmark, { caseNo: "5", paragraph: 5 });
  // pushState changes the fragment, but does not dispatch hashchange.
  h.paragraphs.forEach((p) => { p.getBoundingClientRect = () => ({ top: 930, bottom: 990 }); });
  h.paragraphs[0].getBoundingClientRect = () => ({ top: 196, bottom: 474 });
  h.env.location.hash = "#dream-case-5-paragraph-1";
  h.fire("scroll");
  h.flush();
  assert.equal(h.writes.length, 1);
  assert.deepEqual(h.states.at(-1).bookmark, bookmark);
  h.fire("wheel", { isTrusted: true, target: { closest: () => ({}) } });
  h.flush();
  assert.equal(h.writes.length, 1, "scroll in a modal belongs to the modal");
  h.fire("touchmove", { isTrusted: true });
  h.fire("scroll");
  h.flush();
  assert.deepEqual(h.states.at(-1).bookmark, { caseNo: "5", paragraph: 1 });
  h.controller.dispose();
});

test("selecting the same paragraph by pointer in quick search disarms the previous page gesture", () => {
  const h = setup();
  h.env.location.hash = "#dream-case-5-paragraph-1";
  h.fire("wheel", { isTrusted: true });
  h.flush();
  const { bookmark } = h.states.at(-1);
  assert.deepEqual(bookmark, { caseNo: "5", paragraph: 5 });
  h.fire("click", {
    button: 0,
    target: { closest: (selector) => selector === "dialog[open]" ? {} : null },
  });
  h.paragraphs.forEach((p) => { p.getBoundingClientRect = () => ({ top: 930, bottom: 990 }); });
  h.paragraphs[0].getBoundingClientRect = () => ({ top: 196, bottom: 474 });
  h.fire("scroll");
  h.flush();
  assert.equal(h.writes.length, 1);
  assert.deepEqual(h.states.at(-1).bookmark, bookmark);
  h.controller.dispose();
});

test("a deliberate settled scroll saves only an actually visible open paragraph and avoids redundant state updates", () => {
  const h = setup();
  h.fire("wheel", { isTrusted: true });
  h.fire("scroll");
  h.flush();
  assert.deepEqual(h.states.at(-1).bookmark, { caseNo: "5", paragraph: 5 });
  assert.equal(h.writes[0][0], DREAM_READER_STORAGE_KEY);
  assert.equal(h.writes[0][1].version, 1);
  h.fire("scroll");
  h.flush();
  assert.equal(h.writes.length, 1, "same visible paragraph never rerenders the reader control");
  h.fold.open = false;
  h.paragraphs[0].rect = { top: 150, bottom: 500 };
  h.fire("scroll");
  h.flush();
  assert.equal(h.writes.length, 1, "closed paragraphs cannot become the reading position");
  h.controller.dispose();
});

test("a reading-room dialog blocks pending and new page captures, then ordinary reading resumes", () => {
  const h = setup(JSON.stringify(saved));
  h.fire("wheel", { isTrusted: true });
  assert.equal(h.timers.size, 1, "page scroll schedules a capture before opening the room");
  h.paragraphs[0].rect = { top: 150, bottom: 650 };
  h.dialogAttributes.set("data-dream-dialog-open", "true");
  h.flush();
  assert.equal(h.writes.length, 0, "a pending capture must recheck the dialog state");
  assert.deepEqual(h.states.at(-1).bookmark, saved.bookmark);

  h.fire("wheel", { isTrusted: true });
  h.fire("keydown", { key: "PageDown", isTrusted: true });
  h.fire("scroll");
  h.flush();
  assert.equal(h.writes.length, 0, "wheel and key events inside the room cannot save page text");
  assert.equal(h.timers.size, 0);

  h.dialogAttributes.delete("data-dream-dialog-open");
  h.fire("scroll");
  h.flush();
  assert.equal(h.writes.length, 0, "closing the room does not itself count as reading intent");
  h.fire("wheel", { isTrusted: true });
  h.fire("scroll");
  h.flush();
  assert.deepEqual(h.states.at(-1).bookmark, { caseNo: "5", paragraph: 1 });
  assert.equal(h.writes.length, 1);
  h.controller.dispose();
});

test("closing an untouched reading room by pointer protects the bookmark from restored page scroll", () => {
  const h = setup(JSON.stringify(saved));
  h.fire("wheel", { isTrusted: true });
  h.paragraphs[0].rect = { top: 150, bottom: 650 };
  h.dialogAttributes.set("data-dream-dialog-open", "true");
  h.flush();
  assert.equal(h.writes.length, 0, "the room blocks the page's pending capture");

  // No wheel, keyboard or save action occurs in the room. Document capture
  // sees its close button before the dialog releases the frozen page scroll.
  h.fire("click", {
    button: 0,
    isTrusted: true,
    target: { closest: (selector) => (selector === ".dream-reading-room" ? {} : null) },
  });
  h.dialogAttributes.delete("data-dream-dialog-open");
  h.fire("scroll");
  h.flush();
  assert.equal(h.writes.length, 0, "restoring page scroll cannot reuse pre-room reading intent");
  assert.deepEqual(h.states.at(-1).bookmark, saved.bookmark);

  h.fire("wheel", { isTrusted: true });
  h.fire("scroll");
  h.flush();
  assert.equal(h.writes.length, 1, "the next deliberate reading operation saves normally");
  assert.deepEqual(h.states.at(-1).bookmark, { caseNo: "5", paragraph: 1 });
  h.controller.dispose();
});

test("native room cancellation without a key or click protects the saved paragraph", () => {
  for (const timerElapsed of [false, true]) {
    const h = setup(JSON.stringify(saved));
    h.fire("wheel", { isTrusted: true });
    h.paragraphs[0].rect = { top: 150, bottom: 650 };
    h.dialogAttributes.set("data-dream-dialog-open", "true");
    h.fire("cancel", { bubbles: false, target: { matches: () => false } });
    assert.equal(h.timers.size, 1, "unrelated cancellation leaves the page reader alone");
    if (timerElapsed) h.flush();
    h.fire("cancel", {
      bubbles: false,
      target: { matches: (selector) => selector === ".dream-reading-room" },
    });
    h.dialogAttributes.delete("data-dream-dialog-open");
    h.fire("scroll");
    h.flush();
    assert.equal(h.writes.length, 0);
    assert.deepEqual(h.states.at(-1).bookmark, saved.bookmark);
    h.fire("wheel", { isTrusted: true });
    h.flush();
    assert.equal(h.writes.length, 1);
    assert.deepEqual(h.states.at(-1).bookmark, { caseNo: "5", paragraph: 1 });
    h.controller.dispose();
    assert.equal(h.docListeners.size, 0);
  }
});

test("resume and other fragment jumps protect the stored target through intermediate scroll positions", () => {
  const h = setup(JSON.stringify(saved));
  h.fire("wheel", { isTrusted: true });
  h.fire("click", {
    button: 0,
    target: { closest: () => ({ target: "", hasAttribute: () => false }) },
  });
  h.paragraphs[0].rect = { top: 150, bottom: 650 };
  h.fire("scroll");
  h.flush();
  h.fire("hashchange");
  h.fire("scroll");
  h.flush();
  assert.equal(h.writes.length, 0);
  assert.deepEqual(h.states.at(-1).bookmark, saved.bookmark);
  h.fire("touchmove", { isTrusted: true });
  h.flush();
  assert.deepEqual(
    h.states.at(-1).bookmark,
    { caseNo: "5", paragraph: 1 },
    "fresh reader movement can choose a new position",
  );
  h.controller.dispose();
});

test("comfort changes and bookmark clearing persist independently and suppress layout-induced captures", () => {
  const h = setup(JSON.stringify(saved));
  h.fire("wheel", { isTrusted: true });
  h.controller.setSize("standard");
  h.controller.setSpacing("standard");
  h.fire("scroll");
  h.flush();
  assert.equal(h.writes.length, 2);
  assert.deepEqual(h.writes.at(-1)[1].bookmark, saved.bookmark);
  h.controller.clearBookmark();
  h.fire("scroll");
  h.flush();
  assert.equal(h.states.at(-1).bookmark, null);
  assert.equal(h.writes.at(-1)[1].bookmark, null);
  assert.equal(h.writes.at(-1)[1].size, "standard");
  h.controller.dispose();
  assert.equal(h.attributes.size, 0);
  assert.equal(h.listeners.size, 0);
  assert.equal(h.docListeners.size, 0);
  assert.equal(h.timers.size, 0);
});

test("reader tabs merge edits before storage delivery and never resurrect a removed bookmark", () => {
  const store = new Map([["other", "keep"]]);
  const a = setup(JSON.stringify(saved), false, store);
  const b = setup(null, false, store);
  a.controller.setSize("standard");
  b.controller.setSpacing("standard");
  assert.deepEqual(b.writes.at(-1)[1], { ...saved, size: "standard", spacing: "standard" });
  a.controller.clearBookmark();
  b.controller.setSize("large");
  const latest = { ...saved, spacing: "standard", bookmark: null };
  assert.deepEqual(JSON.parse(store.get(DREAM_READER_STORAGE_KEY)), latest);
  const revisit = setup(null, false, store);
  assert.deepEqual(revisit.states[0], {
    size: "large",
    spacing: "standard",
    bookmark: null,
    available: true,
  });
  assert.equal(revisit.writes.length, 0);
  a.fire("wheel", { isTrusted: true });
  a.flush();
  assert.deepEqual(a.writes.at(-1)[1], {
    ...latest,
    bookmark: { caseNo: "5", paragraph: 5 },
  });
  assert.equal(store.get("other"), "keep");
  assert.equal(store.size, 2);
  for (const tab of [a, b, revisit]) tab.controller.dispose();
});

test("another tab's type change keeps the same open paragraph on the reading line", () => {
  for (const mode of ["reading", "closed", "dialog", "arrival", "bookmark-only"]) {
    const store = new Map();
    const h = setup(null, false, store);
    const moves = [];
    h.env.scrollBy = (options) => moves.push(options);
    if (mode === "closed") h.fold.open = false;
    if (mode === "dialog") h.dialogAttributes.set("data-dream-dialog-open", "true");
    if (mode === "arrival") h.doc.documentElement.matches = () => true;
    const set = h.root.setAttribute;
    h.root.setAttribute = (key, value) => {
      set(key, value);
      if (key === "data-dream-reader-size") h.paragraphs[3].rect = { top: 400, bottom: 760 };
    };
    // y=371 is 31/240 through the paragraph. After the reflow, that
    // point moves to y=446.5.
    h.paragraphs[3].rect = { top: 340, bottom: 580 };
    const edit = mode === "bookmark-only" ? { ...saved, size: "standard", spacing: "standard" } : saved;
    store.set(DREAM_READER_STORAGE_KEY, JSON.stringify(edit));
    h.fire("storage", { key: DREAM_READER_STORAGE_KEY, storageArea: h.env.localStorage });
    assert.equal(moves.length, mode === "reading" ? 1 : 0, mode);
    if (moves.length) {
      assert.equal(moves[0].top, 75.5);
      assert.equal(moves[0].behavior, "instant");
    }
    h.flush();
    assert.deepEqual(h.writes, []);
    assert.deepEqual(h.states.at(-1).bookmark, edit.bookmark);
    h.controller.dispose();
  }
});

test("reader refreshes only from its own storage area and persisted page restores, without writing", () => {
  const key = DREAM_READER_STORAGE_KEY;
  const store = new Map();
  const h = setup(null, false, store);
  const storageArea = h.env.localStorage;
  assert.equal(store.size, 0);
  h.fire("wheel", { isTrusted: true });
  store.set(key, JSON.stringify(saved));
  h.fire("storage", { key, storageArea: {} });
  h.fire("storage", { key, storageArea: null });
  h.fire("storage", { key: null });
  h.fire("storage", { key: "other", storageArea });
  h.fire("pageshow", { persisted: false });
  assert.equal(h.states.length, 1);
  assert.equal(h.timers.size, 1);
  h.fire("storage", { key, storageArea, newValue: "{stale" });
  assert.equal(h.attributes.get("data-dream-reader-size"), "large");
  assert.equal(h.attributes.get("data-dream-reader-spacing"), "comfortable");
  assert.deepEqual(h.states.at(-1).bookmark, saved.bookmark);
  h.fire("scroll");
  h.flush();
  store.delete(key);
  h.fire("storage", { key: null, storageArea });
  assert.deepEqual(h.states.at(-1), h.states[0]);
  store.set(key, JSON.stringify({ ...saved, spacing: 1 }));
  h.fire("pageshow", { persisted: true });
  assert.equal(h.states.at(-1).size, "large");
  assert.equal(h.states.at(-1).spacing, "standard");
  store.set(key, "{bad");
  h.fire("storage", { key, storageArea });
  assert.deepEqual(h.states.at(-1), h.states[0]);
  assert.equal(store.get(key), "{bad");
  assert.equal(h.writes.length, 0);
  h.controller.dispose();
  assert.equal(h.listeners.size, 0);
});

test("a fallback standard is never proof that a failed preference was saved", () => {
  const key = DREAM_READER_STORAGE_KEY;
  const store = new Map();
  const h = setup(JSON.stringify(saved), false, store);
  const storageArea = h.env.localStorage;
  storageArea.setItem = () => {
    throw Error("quota");
  };
  h.controller.setSize("standard");
  h.controller.setSpacing("standard");
  for (const raw of [
    null,
    "{",
    JSON.stringify({ version: 2, size: "standard", spacing: "standard" }),
    JSON.stringify({ version: 1 }),
    JSON.stringify({ version: 1, size: 0, spacing: "other" }),
  ]) {
    if (raw === null) store.delete(key);
    else store.set(key, raw);
    h.fire("storage", { key, storageArea });
    h.fire("pageshow", { persisted: true });
    assert.equal(h.states.at(-1).available, false, raw);
  }
  store.set(key, JSON.stringify({ version: 1, size: "standard" }));
  h.fire("storage", { key, storageArea });
  store.set(key, JSON.stringify(saved));
  h.fire("pageshow", { persisted: true });
  assert.equal(h.states.at(-1).size, "large");
  assert.equal(h.states.at(-1).spacing, "standard");
  assert.equal(h.states.at(-1).available, false);
  store.set(key, JSON.stringify({ ...saved, spacing: "standard" }));
  h.fire("storage", { key, storageArea });
  assert.equal(h.states.at(-1).available, true);
  assert.equal(h.writes.length, 0);
  h.controller.dispose();
});

test("undoing a failed first edit cannot replace the next tab's first saved choice", () => {
  const key = DREAM_READER_STORAGE_KEY;
  for (const field of ["size", "spacing"]) {
    const store = new Map();
    const h = setup(null, false, store);
    const storageArea = h.env.localStorage;
    const { setItem } = storageArea;
    const change = field === "size" ? h.controller.setSize : h.controller.setSpacing;
    let attempts = 0;
    storageArea.setItem = () => {
      attempts++;
      throw Error("quota");
    };
    change(saved[field]);
    change("standard");
    assert.equal(attempts, 2);
    assert.equal(h.states.at(-1).available, false);
    h.fire("pageshow", { persisted: true });
    assert.equal(h.states.at(-1).available, false);
    assert.equal(store.has(key), false);
    const other = field === "size" ? "spacing" : "size";
    store.set(key, JSON.stringify({ ...saved, [other]: "standard" }));
    if (field === "size") {
      h.fire("storage", { key, storageArea });
      assert.equal(h.states.at(-1)[field], saved[field]);
      assert.equal(h.states.at(-1).available, true);
    }
    storageArea.setItem = setItem;
    if (field === "size") h.controller.setSpacing(saved.spacing);
    else h.controller.setSize(saved.size);
    assert.deepEqual(h.writes, [[key, saved]]);
    assert.equal(h.states.at(-1).available, true);
    h.controller.dispose();
  }
});

test("a failed default choice stays pending without an explicit undo on a readable empty store", () => {
  const key = DREAM_READER_STORAGE_KEY;
  for (const raw of [null, "{", "null", '{"version":2}', "denied"]) {
    const store = new Map();
    const h = setup(raw, false, store);
    const storageArea = h.env.localStorage;
    const { getItem } = storageArea;
    storageArea.setItem = () => {
      throw Error("quota");
    };
    if (raw !== null) h.controller.setSize("large");
    if (raw === "denied")
      storageArea.getItem = () => {
        throw Error("denied");
      };
    h.controller.setSize("standard");
    storageArea.getItem = getItem;
    store.set(key, JSON.stringify(saved));
    h.fire("storage", { key, storageArea });
    assert.equal(h.states.at(-1).size, "standard", raw);
    assert.equal(h.states.at(-1).available, false, raw);
    h.controller.dispose();
  }
});

test("a second failed edit retires preferences already confirmed on the pre-write read", () => {
  const key = DREAM_READER_STORAGE_KEY;
  const store = new Map();
  const h = setup(JSON.stringify(saved), false, store);
  const { setItem } = h.env.localStorage;
  h.env.localStorage.setItem = () => {
    throw Error("quota");
  };
  h.controller.setSize("standard");
  store.set(key, JSON.stringify({ ...saved, size: "standard" }));
  h.controller.setSpacing("standard");
  assert.equal(h.states.at(-1).available, false);
  store.set(key, JSON.stringify(saved));
  h.env.localStorage.setItem = setItem;
  h.controller.clearBookmark();
  assert.deepEqual(h.writes, [[key, { ...saved, spacing: "standard", bookmark: null }]]);
  h.controller.dispose();
});

test("selecting an already confirmed setting does not queue a stale retry", () => {
  const key = DREAM_READER_STORAGE_KEY;
  const store = new Map();
  const h = setup(JSON.stringify(saved), false, store);
  const { setItem } = h.env.localStorage;
  let attempts = 0;
  h.env.localStorage.setItem = () => {
    attempts++;
    throw Error("quota");
  };
  h.controller.setSize("standard");
  const matched = { ...saved, size: "standard", spacing: "standard" };
  store.set(key, JSON.stringify(matched));
  h.controller.setSpacing("standard");
  assert.equal(attempts, 1, "both preferences are already present before event delivery");
  assert.equal(h.states.at(-1).available, true);
  assert.deepEqual(h.states.at(-1).bookmark, saved.bookmark);
  store.set(key, JSON.stringify(saved));
  h.env.localStorage.setItem = setItem;
  h.controller.clearBookmark();
  assert.deepEqual(h.writes, [[key, { ...saved, bookmark: null }]]);
  h.controller.dispose();
});

test("a matching setting cannot confirm or commit an unsaved scroll position", () => {
  const h = setup(JSON.stringify(saved));
  const { setItem } = h.env.localStorage;
  let attempts = 0;
  h.env.localStorage.setItem = () => {
    attempts++;
    throw Error("quota");
  };
  h.fire("wheel", { isTrusted: true });
  h.flush();
  h.controller.setSize(saved.size);
  assert.equal(attempts, 1);
  assert.equal(h.states.at(-1).available, false);
  assert.deepEqual(h.states.at(-1).bookmark, { caseNo: "5", paragraph: 5 });
  h.env.localStorage.setItem = setItem;
  h.controller.setSpacing("standard");
  assert.deepEqual(h.writes[0][1], { ...saved, spacing: "standard" });
  assert.deepEqual(h.states.at(-1).bookmark, saved.bookmark);
  assert.equal(h.states.at(-1).available, true);
  h.controller.dispose();
});

test("a matching preference still commits other pending edits and repairs implicit defaults", () => {
  const key = DREAM_READER_STORAGE_KEY;
  const h = setup(JSON.stringify(saved));
  const { setItem } = h.env.localStorage;
  h.env.localStorage.setItem = () => {
    throw Error("quota");
  };
  h.controller.setSize("standard");
  h.env.localStorage.setItem = setItem;
  h.controller.setSpacing("comfortable");
  assert.deepEqual(h.writes, [[key, { ...saved, size: "standard" }]]);
  h.controller.dispose();
  const malformed = setup("{");
  malformed.controller.setSize("standard");
  assert.equal(malformed.writes[0][1].size, "standard");
  malformed.controller.dispose();
});

test("a denied read cannot overwrite a bookmark and failed settings retry after quota recovery", () => {
  const key = DREAM_READER_STORAGE_KEY;
  const store = new Map();
  const h = setup(JSON.stringify(saved), false, store);
  const storageArea = h.env.localStorage;
  const { getItem, setItem } = storageArea;
  storageArea.getItem = () => {
    throw Error("denied");
  };
  h.controller.setSize("standard");
  assert.equal(h.states.at(-1).available, false);
  assert.equal(h.states.at(-1).size, "standard");
  assert.equal(h.writes.length, 0);
  storageArea.getItem = getItem;
  storageArea.setItem = () => {
    throw Error("quota");
  };
  h.controller.clearBookmark();
  assert.equal(store.get(key), JSON.stringify(saved));
  const latest = { ...saved, bookmark: { caseNo: "0", paragraph: 2 } };
  store.set(key, JSON.stringify(latest));
  h.fire("storage", { key, storageArea });
  assert.equal(h.states.at(-1).size, "standard");
  assert.equal(h.states.at(-1).available, false);
  storageArea.setItem = setItem;
  h.controller.setSpacing("standard");
  assert.deepEqual(h.writes, [[key, { ...latest, size: "standard", spacing: "standard" }]]);
  assert.equal(h.states.at(-1).available, true);
  h.controller.dispose();
});

test("while writes keep failing, a typography edit preserves a local capture or removal", () => {
  for (const removing of [true, false]) {
    const h = setup(removing ? JSON.stringify(saved) : null);
    h.env.localStorage.setItem = () => {
      throw Error("quota");
    };
    if (removing) h.controller.clearBookmark();
    else {
      h.fire("wheel", { isTrusted: true });
      h.flush();
    }
    h.controller.setSize(removing ? "standard" : "large");
    assert.deepEqual(h.states.at(-1).bookmark, removing ? null : { caseNo: "5", paragraph: 5 });
    assert.equal(h.states.at(-1).available, false);
    assert.equal(h.writes.length, 0);
    h.controller.dispose();
  }
});

test("a stale remove action cannot clear a different paragraph before its storage event", () => {
  const key = DREAM_READER_STORAGE_KEY;
  const store = new Map();
  const h = setup(JSON.stringify(saved), false, store);
  const latest = { ...saved, bookmark: { caseNo: "5", paragraph: 2 } };
  store.set(key, JSON.stringify(latest));
  h.controller.clearBookmark();
  assert.deepEqual(h.states.at(-1).bookmark, latest.bookmark);
  assert.equal(h.writes.length, 0);
  h.controller.dispose();
});

test("failed removal only follows the same bookmark until a new reading action supersedes it", () => {
  const key = DREAM_READER_STORAGE_KEY;
  for (const action of ["setting", "remote", "room", "scroll"]) {
    const store = new Map();
    const h = setup(JSON.stringify(saved), false, store);
    const storageArea = h.env.localStorage;
    const { setItem } = storageArea;
    storageArea.setItem = () => {
      throw Error("quota");
    };
    h.controller.clearBookmark();
    store.set(key, JSON.stringify({ ...saved, spacing: "standard" }));
    h.fire("storage", { key, storageArea });
    h.fire("pageshow", { persisted: true });
    assert.equal(h.states.at(-1).bookmark, null);
    assert.equal(h.states.at(-1).available, false);
    assert.equal(h.writes.length, 0);
    storageArea.setItem = setItem;
    const remote = { caseNo: "1", paragraph: 2 };
    if (action === "remote") store.set(key, JSON.stringify({ ...saved, bookmark: remote }));
    if (action === "room") h.fire("dream-reader-state-change");
    if (action === "scroll") {
      h.fire("wheel", { isTrusted: true });
      h.flush();
    }
    h.controller.setSize("standard");
    const expected = {
      setting: null,
      remote,
      room: saved.bookmark,
      scroll: { caseNo: "5", paragraph: 5 },
    };
    assert.deepEqual(JSON.parse(store.get(key)).bookmark, expected[action], action);
    assert.equal(h.states.at(-1).available, true);
    h.controller.dispose();
  }
});

test("a failed capture needs fresh reading intent and is never committed by a setting", () => {
  for (const retry of [false, true]) {
    const h = setup();
    const { setItem } = h.env.localStorage;
    h.env.localStorage.setItem = () => {
      throw Error("quota");
    };
    h.fire("wheel", { isTrusted: true });
    h.flush();
    h.env.localStorage.setItem = setItem;
    h.fire("scroll");
    assert.equal(h.timers.size, 0);
    if (retry) {
      h.fire("wheel", { isTrusted: true });
      h.flush();
    } else h.controller.setSize("large");
    assert.equal(h.writes.length, 1);
    assert.deepEqual(h.writes[0][1].bookmark, retry ? { caseNo: "5", paragraph: 5 } : null);
    h.controller.dispose();
  }
});

test("a room save resolves only matching failed preferences and releases them for future changes", () => {
  const key = DREAM_READER_STORAGE_KEY;
  const store = new Map();
  const h = setup(null, false, store);
  const storageArea = h.env.localStorage;
  const { setItem } = storageArea;
  storageArea.setItem = () => {
    throw Error("quota");
  };
  h.controller.setSize("large");
  h.controller.setSpacing("comfortable");
  storageArea.setItem = setItem;
  store.set(key, JSON.stringify({ ...saved, spacing: "standard" }));
  h.fire("dream-reader-state-change");
  assert.equal(h.states.at(-1).available, false);
  assert.equal(h.states.at(-1).spacing, "comfortable");
  store.set(key, JSON.stringify({ ...saved, size: "standard" }));
  h.fire("storage", { key, storageArea });
  assert.equal(h.states.at(-1).size, "standard");
  assert.equal(h.states.at(-1).available, true);
  assert.equal(h.writes.length, 0);
  h.controller.setSpacing("standard");
  assert.deepEqual(h.writes, [[key, { ...saved, size: "standard", spacing: "standard" }]]);
  h.controller.dispose();
});

test("synthetic scroll intent, controls, hidden pages and cancelled timers cannot save a false position", () => {
  const h = setup();
  h.fire("wheel", { isTrusted: false });
  h.fire("scroll");
  h.flush();
  h.fire("keydown", { key: " ", target: { closest: () => ({ tagName: "BUTTON" }) } });
  h.flush();
  assert.equal(h.writes.length, 0);
  h.fire("keydown", { key: "PageDown", isTrusted: true });
  h.doc.hidden = true;
  h.fire("visibilitychange");
  h.flush();
  assert.equal(h.writes.length, 0);
  h.doc.hidden = false;
  h.fire("wheel", { isTrusted: true });
  h.fire("pagehide");
  h.flush();
  assert.equal(h.writes.length, 0);
  h.fire("wheel", { isTrusted: true });
  h.controller.dispose();
  h.flush();
  assert.equal(h.writes.length, 0);
});

test("malformed and denied storage preserve usable settings without crashing or auto-restoring navigation", () => {
  const malformed = setup("{broken");
  assert.equal(malformed.states[0].size, "standard");
  malformed.controller.setSize("large");
  assert.equal(malformed.writes[0][1].size, "large");
  malformed.controller.dispose();
  const denied = setup(null, true);
  assert.equal(denied.states[0].available, false);
  denied.controller.setSize("large");
  denied.controller.setSpacing("comfortable");
  assert.equal(denied.attributes.get("data-dream-reader-size"), "large");
  assert.equal(denied.states.at(-1).spacing, "comfortable");
  denied.controller.dispose();
});

test("paragraph native links open their chapter and use the existing keyboard focus contract", () => {
  const h = setup();
  h.fold.open = false;
  const rootListeners = new Map();
  const frames = new Map();
  let focused = 0;
  const paragraph = h.paragraphs[3];
  paragraph.focus = (options) => {
    assert.deepEqual(options, { preventScroll: true });
    focused++;
  };
  const root = {
    ...h.root,
    contains: (node) => node === paragraph || node === h.fold || node.isLink,
    querySelector: (selector) => selector === `#${paragraph.id}` ? paragraph : null,
    querySelectorAll: () => (h.fold.open ? [h.fold] : []),
    addEventListener: (name, listener) => rootListeners.set(name, listener),
    removeEventListener: (name) => rootListeners.delete(name),
  };
  h.env.location.hash = "#dream-case-5-paragraph-4";
  h.env.requestAnimationFrame = (cb) => {
    frames.set(1, cb);
    return 1;
  };
  h.env.cancelAnimationFrame = (id) => frames.delete(id);
  let location;
  const cleanup = mountDreamChapterNavigation(
    root,
    (state) => {
      location = state;
    },
    h.env,
  );
  assert.equal(h.fold.open, true);
  assert.equal(location.current, "5");
  rootListeners.get("click")({
    button: 0,
    detail: 0,
    target: {
      closest: () => ({
        isLink: true,
        target: "",
        hasAttribute: () => false,
        getAttribute: () => "#dream-case-5-paragraph-4",
      }),
    },
  });
  frames.get(1)();
  assert.equal(focused, 1);
  cleanup();
  h.controller.dispose();
});

test("reader support stays outside the chapter index focus path and preferences target only synopsis paragraphs", () => {
  const component = readFileSync(
    new URL("../src/components/dream-chapter/dream-story-navigation.tsx", import.meta.url),
    "utf8",
  );
  const css = readFileSync(new URL("../src/styles-dream-reader.css", import.meta.url), "utf8");
  assert.ok(
    component.indexOf("<DreamReaderSupport onChange={setReader} />") <
      component.indexOf('id="dream-chapter-index"'),
  );
  assert.match(
    component,
    /href=\{`#dream-case-\$\{savedCase.no\}-paragraph-\$\{reader.bookmark.paragraph\}`\}/,
  );
  assert.match(css, /min-height: 44px/);
  assert.match(
    css,
    /data-dream-reader-size="large"[^]*?\.dream-story-case-body\s*>\s*\[data-dream-reading-paragraph\]/,
  );
  assert.match(css, /data-dream-reader-spacing="comfortable"[^]*?line-height: 2\.3/);
  assert.doesNotMatch(css, /position:\s*(?:fixed|sticky)/);
});
