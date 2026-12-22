import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import {
  galleryFirstRowPriorityBridgeScript,
  galleryGridImage,
  prioritizeGalleryFirstRow,
} from "../src/components/gallery/gallery-grid-image.ts";

class MockResizeObserver {
  static instances = [];

  constructor(callback) {
    this.callback = callback;
    this.disconnected = false;
    this.observeCalls = [];
    MockResizeObserver.instances.push(this);
  }

  observe(image) {
    this.observeCalls.push(image);
  }

  disconnect() {
    this.disconnected = true;
  }
}

class MockImage extends EventTarget {
  constructor({ complete = false, width = 207.25 } = {}) {
    super();
    this.complete = complete;
    this.width = width;
    this.attributes = new Map([
      ["sizes", "auto, (max-width: 700px) 46vw, 22vw"],
      ["loading", "lazy"],
    ]);
    this.src = "/gallery/g01-320.webp";
    this.srcset = "/gallery/g01-320.webp 320w, /gallery/g01-640.webp 640w";
    this.mutations = [];
  }

  getAttribute(name) {
    return this.attributes.get(name) ?? null;
  }

  setAttribute(name, value) {
    this.mutations.push([name, String(value)]);
    this.attributes.set(name, String(value));
  }

  removeAttribute(name) {
    this.mutations.push([name, null]);
    this.attributes.delete(name);
  }

  getBoundingClientRect() {
    return { width: this.width };
  }
}

function row(top, { complete = false, width = 200, height = 200 } = {}) {
  const image = new MockImage({ complete });
  let measurements = 0;
  return {
    image,
    get measurements() {
      return measurements;
    },
    getBoundingClientRect: () => {
      measurements++;
      return { top, width, height };
    },
    querySelector: (selector) => (selector === "img" ? image : null),
  };
}

function withResizeObserver(callback) {
  const original = globalThis.ResizeObserver;
  globalThis.ResizeObserver = MockResizeObserver;
  MockResizeObserver.instances = [];
  try {
    callback();
  } finally {
    if (original === undefined) delete globalThis.ResizeObserver;
    else globalThis.ResizeObserver = original;
  }
}

test("uses actual image widths for only the first unfinished collection row", () => {
  withResizeObserver(() => {
    const a = row(420);
    const b = row(420.5);
    const cached = row(420, { complete: true });
    const below = row(780);
    const hidden = row(420, { width: 0 });

    assert.equal(prioritizeGalleryFirstRow({ children: [a, b, cached, below, hidden] }), 2);
    for (const candidate of [a.image, b.image]) {
      assert.equal(candidate.getAttribute("sizes"), "207.25px");
      assert.equal(candidate.getAttribute("fetchpriority"), "high");
      assert.equal(candidate.getAttribute("loading"), "eager");
      assert.deepEqual(candidate.mutations.slice(-3), [
        ["sizes", "207.25px"],
        ["fetchpriority", "high"],
        ["loading", "eager"],
      ]);
    }
    assert.equal(cached.image.getAttribute("loading"), "lazy");
    assert.equal(below.image.getAttribute("loading"), "lazy");
    assert.equal(hidden.image.getAttribute("loading"), "lazy");
    assert.equal(below.measurements, 1);
    assert.equal(hidden.measurements, 0);
  });
});

test("restores original lazy sizing and request priority after load or error", () => {
  withResizeObserver(() => {
    const loaded = row(200).image;
    const failed = row(200).image;
    const originalSizes = loaded.getAttribute("sizes");
    const grid = (image) => ({
      children: [
        {
          getBoundingClientRect: () => ({ top: 100, width: 200, height: 200 }),
          querySelector: () => image,
        },
      ],
    });
    prioritizeGalleryFirstRow(grid(loaded));
    prioritizeGalleryFirstRow(grid(failed));
    const [loadedObserver, failedObserver] = MockResizeObserver.instances;

    loaded.complete = true;
    loaded.dispatchEvent(new Event("load"));
    failed.dispatchEvent(new Event("error"));
    for (const image of [loaded, failed]) {
      assert.equal(image.getAttribute("sizes"), originalSizes);
      assert.equal(image.getAttribute("loading"), "lazy");
      assert.equal(image.getAttribute("fetchpriority"), null);
      assert.equal(image.src, "/gallery/g01-320.webp");
      assert.equal(image.srcset, "/gallery/g01-320.webp 320w, /gallery/g01-640.webp 640w");
    }
    assert.equal(loadedObserver.disconnected, true);
    assert.equal(failedObserver.disconnected, true);
  });
});

test("refreshes exact sizes on resize, deduplicates repeated entry, and releases on detach", () => {
  withResizeObserver(() => {
    const candidate = row(200);
    const image = candidate.image;
    const release = galleryGridImage("standard", 1024, 1536).ref(image);
    const grid = { children: [candidate] };
    assert.equal(prioritizeGalleryFirstRow(grid), 1);
    const observer = MockResizeObserver.instances[0];
    image.width = 318.5;
    observer.callback([{ target: image }]);
    assert.equal(image.getAttribute("sizes"), "318.50px");

    assert.equal(prioritizeGalleryFirstRow(grid), 0);
    assert.equal(MockResizeObserver.instances.length, 1);
    release();
    assert.equal(observer.disconnected, true);
    assert.equal(image.getAttribute("sizes"), null);
    assert.equal(image.getAttribute("loading"), "lazy");
    assert.equal(image.getAttribute("fetchpriority"), null);
    observer.callback([{ target: image }]);
    assert.equal(image.getAttribute("sizes"), null);
    image.dispatchEvent(new Event("load"));
    assert.equal(image.getAttribute("loading"), "lazy");
  });
});

test("supports filtered grids and direct or clicked collection entries", () => {
  const filteredFirst = row(200);
  assert.equal(prioritizeGalleryFirstRow({ children: [filteredFirst] }), 1);
  assert.equal(prioritizeGalleryFirstRow({ children: [] }), 0);
  assert.equal(prioritizeGalleryFirstRow(null), 0);

  const page = readFileSync(
    new URL("../src/components/gallery/gallery-page.tsx", import.meta.url),
    "utf8",
  );
  assert.equal(
    (page.match(/onClick=\{\(\) => prioritizeGalleryFirstRow\(gridRef\.current\)\}/g) ?? []).length,
    2,
  );
  assert.match(page, /window\.location\.hash === "#gallery-collection"/);
  assert.match(page, /window\.addEventListener\("hashchange", prioritizeLinkedCollection\)/);
  assert.match(page, /handoffGalleryFirstRowPriorityBridge\(\)/);
  assert.match(page, /disposeGalleryFirstRowPriorityController\(\)/);
  const route = readFileSync(new URL("../src/routes/gallery.tsx", import.meta.url), "utf8");
  assert.match(
    route,
    /id: "gallery-first-row-priority"[\s\S]*?galleryFirstRowPriorityBridgeScript\(\)/,
  );
});

test("SSR bridge captures only unmodified primary collection clicks before React", () => {
  const documentListeners = new Map();
  const windowListeners = new Map();
  const imageRow = row(200);
  const grid = { children: [imageRow] };
  const document = {
    readyState: "loading",
    addEventListener: (name, listener) => documentListeners.set(name, listener),
    removeEventListener: (name) => documentListeners.delete(name),
    querySelector: (selector) => (selector === "#gallery-collection .gallery-grid" ? grid : null),
  };
  const window = {
    location: { pathname: "/gallery", hash: "" },
    addEventListener: (name, listener) => windowListeners.set(name, listener),
    removeEventListener: (name) => windowListeners.delete(name),
  };
  class MockElement {
    closest(selector) {
      return selector === 'a[href="#gallery-collection"]' ? this : null;
    }
  }
  runInNewContext(galleryFirstRowPriorityBridgeScript(), {
    window,
    document,
    Element: MockElement,
    ResizeObserver: MockResizeObserver,
    getComputedStyle: () => ({ display: "flex" }),
  });

  const click = {
    target: new MockElement(),
    button: 0,
    defaultPrevented: false,
    altKey: false,
    ctrlKey: false,
    metaKey: false,
    shiftKey: false,
  };
  documentListeners.get("click")({ ...click, metaKey: true });
  assert.equal(imageRow.image.getAttribute("loading"), "lazy");
  documentListeners.get("click")({ ...click, button: 1 });
  assert.equal(imageRow.image.getAttribute("loading"), "lazy");
  documentListeners.get("click")(click);
  assert.equal(imageRow.image.getAttribute("loading"), "eager");
  assert.equal(imageRow.image.getAttribute("sizes"), "207.25px");
  assert.equal(imageRow.image.getAttribute("fetchpriority"), "high");
  const oldWindow = globalThis.window;
  globalThis.window = window;
  const cleanup = galleryGridImage("standard", 1024, 1536).ref(imageRow.image);
  assert.equal(imageRow.image.getAttribute("sizes"), "207.25px");
  assert.equal(imageRow.image.getAttribute("loading"), "eager");
  cleanup();
  assert.equal(imageRow.image.getAttribute("sizes"), null);
  assert.equal(imageRow.image.getAttribute("loading"), "lazy");
  if (oldWindow === undefined) delete globalThis.window;
  else globalThis.window = oldWindow;
  window.__galleryFirstRowPriorityController.handoff();
  assert.equal(documentListeners.has("click"), false);
  assert.equal(windowListeners.has("hashchange"), false);
});

test("SSR hash restoration only raises priority and keeps auto sizes lazy", () => {
  const documentListeners = new Map();
  const windowListeners = new Map();
  const candidate = row(200);
  const grid = { children: [candidate] };
  const document = {
    readyState: "complete",
    addEventListener: (name, listener) => documentListeners.set(name, listener),
    removeEventListener: (name) => documentListeners.delete(name),
    querySelector: () => grid,
  };
  const window = {
    location: { pathname: "/gallery", hash: "#gallery-collection" },
    addEventListener: (name, listener) => windowListeners.set(name, listener),
    removeEventListener: (name) => windowListeners.delete(name),
  };
  runInNewContext(galleryFirstRowPriorityBridgeScript(), {
    window,
    document,
    ResizeObserver: MockResizeObserver,
  });
  assert.equal(candidate.image.getAttribute("loading"), "lazy");
  assert.equal(candidate.image.getAttribute("sizes"), "auto, (max-width: 700px) 46vw, 22vw");
  assert.equal(candidate.image.getAttribute("fetchpriority"), "high");
});

test("hash restoration and unstable layout retain native lazy auto sizing", () => {
  const candidate = row(200);
  const previous = globalThis.getComputedStyle;
  globalThis.getComputedStyle = () => ({ display: "block" });
  try {
    assert.equal(prioritizeGalleryFirstRow({ children: [candidate] }), 1);
    assert.equal(candidate.image.getAttribute("loading"), "lazy");
    assert.equal(candidate.image.getAttribute("sizes"), "auto, (max-width: 700px) 46vw, 22vw");
    assert.equal(candidate.image.getAttribute("fetchpriority"), "high");
    candidate.image.dispatchEvent(new Event("error"));
    assert.equal(candidate.image.getAttribute("fetchpriority"), null);
  } finally {
    if (previous === undefined) delete globalThis.getComputedStyle;
    else globalThis.getComputedStyle = previous;
  }
});

function earlyGridSelection() {
  const view = new EventTarget();
  const doc = Object.assign(new EventTarget(), { readyState: "loading", hidden: false });
  const timers = new Map();
  const assignments = [];
  let tick = 0;
  Object.assign(view, {
    location: {
      pathname: "/gallery", origin: "https://example.test", href: "https://example.test/gallery",
      assign: (href) => assignments.push(href),
    },
    setTimeout(callback) { timers.set(++tick, callback); return tick; },
    clearTimeout(id) { timers.delete(id); },
  });
  class Item {
    constructor(id) {
      this.dataset = { galleryArtwork: id };
      this.origin = view.location.origin;
      this.pathname = "/gallery/" + id + "-1024.webp";
      this.href = this.origin + this.pathname;
      this.isConnected = true;
      this.target = "";
    }
    closest(selector) {
      return [".gallery-grid a.gallery-work-open", "[data-gallery-artwork]"].includes(selector)
        ? this : null;
    }
    hasAttribute(name) { return name === "download" && this.download; }
  }
  let handler;
  const add = doc.addEventListener.bind(doc);
  doc.addEventListener = (type, callback, options) => {
    if (type === "click") handler = callback;
    add(type, callback, options);
  };
  runInNewContext(galleryFirstRowPriorityBridgeScript(), {
    window: view, document: doc, Element: Item, URL, AbortController,
  });
  return {
    view, doc, timers, assignments, Item,
    pick(opener, extras = {}) {
      let prevented = 0, stopped = 0;
      handler({
        button: 0, detail: 1, target: opener, isTrusted: true,
        preventDefault() { prevented++; },
        stopImmediatePropagation() { stopped++; },
        ...extras,
      });
      return [prevented, stopped];
    },
    take: () => view.__galleryFirstRowPriorityController.handoff(),
    expire() { for (const cb of [...timers.values()]) cb(); },
  };
}

test("a streamed grid keeps only the most recent plain tap or keyboard choice for the viewer", () => {
  for (const detail of [0, 1]) {
    const ui = earlyGridSelection();
    const item = new ui.Item("g02");
    assert.deepEqual(ui.pick(new ui.Item("g01")), [1, 1]);
    assert.deepEqual(ui.pick(item, { detail }), [1, 1]);
    assert.equal(ui.timers.size, 1);
    const claimed = ui.take();
    assert.equal(claimed?.opener, item);
    assert.equal(claimed.id, "g02");
    assert.equal(claimed.keyboard, detail === 0);
    assert.equal(ui.take(), undefined);
    assert.equal(ui.timers.size, 0);
    ui.expire();
    assert.deepEqual(ui.assignments, []);
    assert.deepEqual(ui.pick(item), [0, 0]);
  }
});

test("modifier clicks, downloads, outside URLs and shared viewer entries stay native before hydration", () => {
  const ui = earlyGridSelection();
  for (const flags of [
    { metaKey: true }, { ctrlKey: true }, { altKey: true }, { shiftKey: true },
    { button: 1 }, { defaultPrevented: true }, { isTrusted: false },
  ]) assert.deepEqual(ui.pick(new ui.Item("g02"), flags), [0, 0]);
  for (const attr of [
    { target: "_blank" }, { download: true }, { origin: "https://else.test" },
    { pathname: "/gallery/g01-1024.webp" }, { pathname: "/gallery/g02-not-a-size.webp" },
    { hash: "#other" }, { search: "?other=1" },
  ])
    assert.deepEqual(ui.pick(Object.assign(new ui.Item("g02"), attr)), [0, 0]);
  assert.deepEqual(ui.pick(new ui.Item("u-1234")), [0, 0]);
  ui.view.location.href += "?work=g01";
  assert.deepEqual(ui.pick(new ui.Item("g02")), [0, 0]);
  assert.equal(ui.take(), undefined);
  assert.equal(ui.timers.size, 0);
});

test("an abandoned early artwork never opens late, but a failed start retains the native image fallback", () => {
  for (const change of ["Escape", "Tab", "popstate", "pagehide", "hashchange", "visibilitychange",
    "wheel", "pointerdown", "replaced", "detached", "other location", "startup stalled"]) {
    const ui = earlyGridSelection();
    const item = new ui.Item("g02");
    assert.deepEqual(ui.pick(item), [1, 1]);
    if (change === "Escape" || change === "Tab")
      ui.view.dispatchEvent(Object.assign(new Event("keydown"), { key: change }));
    else if (change === "replaced") item.href = "https://example.test/gallery/g03-1536.webp";
    else if (change === "detached") item.isConnected = false;
    else if (change === "other location") ui.view.location.href += "#top";
    else if (change === "visibilitychange") ui.doc.dispatchEvent(new Event(change));
    else if (change !== "startup stalled") ui.view.dispatchEvent(new Event(change));
    ui.expire();
    assert.deepEqual(ui.assignments, change === "startup stalled" ? [item.href] : [], change);
    assert.equal(ui.take(), undefined);
    assert.equal(ui.timers.size, 0);
  }
});
