import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../src/components/discussion/site-discussion.tsx", import.meta.url), "utf8");
const code = ts.transpileModule(
  source.slice(source.indexOf("const IMAGE_ANCHOR"), source.indexOf("function PictureMarks")) +
    "\nglobalThis.scanPictures = useSitePictures;",
  { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
).outputText;

function fixture(count, resolve = async (src) => "image:" + src) {
  class Photo {
    constructor(src) { this.src = src; this.alt = src; }
    isConnected = true;
    dataset = {};
    closest(selector) { return selector === "main" ? this : null; }
    getAttribute(name) { return name === "src" ? this.src : null; }
    querySelector() { return null; }
    matches(selector) { return selector.includes("img"); }
  }
  const photos = Array.from({ length: count }, (_, n) => new Photo("photo" + n));
  const events = new EventTarget();
  const calls = [];
  let items = [], frame, notify, cleanup, filter, scans = 0;
  const context = {
    Element: Photo,
    document: { body: {}, querySelectorAll: () => { scans++; return photos; } },
    window: {
      requestAnimationFrame(fn) { frame = fn; return 1; },
      cancelAnimationFrame() { frame = undefined; },
      addEventListener: events.addEventListener.bind(events),
      removeEventListener: events.removeEventListener.bind(events),
    },
    discussionPageTarget: () => "page:world",
    discussionImageTarget(src) { calls.push(src); return resolve(src); },
    MutationObserver: class {
      constructor(callback) { notify = callback; }
      observe(_, options) { filter = options.attributeFilter; }
      disconnect() { notify = null; }
    },
    useState: (initial) => [initial, (next) => { items = next(items); }],
    useEffect(fn) { cleanup = fn(); },
  };
  runInNewContext(code, context);
  context.scanPictures("/world");
  return {
    photos, calls,
    get items() { return items; },
    get scans() { return scans; },
    outsideMutation() {
      const menuPicture = new Photo("menu-cover");
      menuPicture.closest = () => null;
      notify([{ type: "attributes", target: menuPicture, attributeName: "src" }]);
    },
    change(target, attributeName = "src") {
      if (filter.includes(attributeName)) notify([{ type: "attributes", target, attributeName }]);
    },
    online() { events.dispatchEvent(new Event("online")); },
    async draw() {
      const run = frame;
      frame = undefined;
      run?.();
      await new Promise((done) => setImmediate(done));
    },
    close() { cleanup(); },
  };
}

test("switching a single picture does not query the entire discussion registry again", async () => {
  const view = fixture(159);
  await view.draw();
  assert.equal(view.items.length, 159);
  for (let i = 1; i <= 10; i++) {
    view.photos[0].src = "new" + i;
    view.change(view.photos[0]);
    await view.draw();
    assert.equal(view.items[0].target, "image:new" + i);
  }
  assert.equal(view.calls.length, 169);
  view.photos[1].dataset.discussionLabel = "更新";
  view.change(view.photos[1], "data-discussion-label");
  await view.draw();
  assert.equal(view.items[1].title, "更新");
  assert.equal(view.calls.length, 169);
  view.close();
});

test("a delayed image lookup cannot label a replacement image with the previous thread", async () => {
  const initial = Promise.withResolvers();
  const view = fixture(1, (src) => src === "photo0" ? initial.promise : Promise.resolve("image:new"));
  await view.draw();
  view.photos[0].src = "replacement";
  view.photos[0].alt = "new artwork";
  view.change(view.photos[0]);
  initial.resolve("image:old");
  await new Promise((done) => setImmediate(done));
  assert.deepEqual(Array.from(view.items, (p) => p.target), []);
  await view.draw();
  assert.equal(view.items[0].target, "image:new");
  assert.equal(view.items[0].title, "new artwork");
  view.close();
});

test("a registry failure stays retryable, while reordering reassigns duplicate occurrences", async () => {
  let failed = true;
  const view = fixture(2, async () => {
    if (failed) throw new Error("offline");
    return "image:same";
  });
  await view.draw();
  assert.equal(view.items.length, 0);
  failed = false;
  view.online();
  await view.draw();
  assert.equal(view.items.length, 2);
  const first = view.photos[0];
  view.photos.reverse();
  view.change(first, "hidden");
  await view.draw();
  assert.equal(view.items[1].image, first);
  assert.equal(view.items[1].anchor, "discussion-picture-same~2");
  assert.equal(view.calls.length, 4);
  view.close();
});

test("image churn outside main does not rescan the page", async () => {
  const view = fixture(3);
  await view.draw();
  for (let i = 0; i < 5; i++) {
    view.outsideMutation();
    await view.draw();
  }
  assert.equal(view.scans, 1);
  view.close();
});

const site = ts.transpileModule(
  source.slice(source.indexOf("function SiteDiscussion("), source.indexOf("export { SiteDiscussion")) +
    "\nglobalThis.renderSite = SiteDiscussion;",
  { compilerOptions: { target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.CommonJS } },
).outputText;

function pictureDialog() {
  const frames = new Map();
  let sequence = 0;
  const opener = { isConnected: true, focus: () => { document.activeElement = opener; } };
  const document = { body: {}, documentElement: {} };
  const picture = { title: "写真", anchor: "discussion-picture-first~1", target: "image:first" };
  const jsx = (type, props) => ({ type, props });
  const context = {
    exports: {},
    require: () => ({ jsx, jsxs: jsx, Fragment: "fragment" }),
    document, window: {
      requestAnimationFrame(fn) { frames.set(++sequence, fn); return sequence; },
      cancelAnimationFrame(id) { frames.delete(id); },
    },
    discussionPageTarget: () => "page:world-ep-06",
    useSitePictures: () => [],
    PictureMarks: "marks",
    DiscussionDialog: "dialog",
    useState: () => [picture, () => {}],
    useRef: (current) => ({ current }),
    useCallback: (callback) => callback,
    useEffect: () => {},
  };
  runInNewContext(site, context);
  const controls = context.renderSite({ pathname: "/world/ep/06" }).props.children;
  const marks = controls.find((part) => part?.type === "marks").props;
  const dialog = controls.find((part) => part?.type === "dialog").props;
  marks.open(picture, opener);
  document.activeElement = document.body;
  return { document, opener, close: dialog.onClose, reopen: () => marks.open(picture, opener),
    paint() {
      const queue = [...frames.values()];
      frames.clear();
      queue.forEach((callback) => callback());
    },
  };
}

test("closing a picture comment returns focus only if the reader has not moved on", () => {
  const ui = pictureDialog();
  ui.close();
  ui.paint();
  ui.paint();
  assert.equal(ui.document.activeElement, ui.opener);
  ui.reopen();
  ui.close();
  ui.paint();
  const next = {};
  ui.document.activeElement = next;
  ui.paint();
  assert.equal(ui.document.activeElement, next);
  ui.document.activeElement = ui.document.body;
  ui.reopen();
  ui.close();
  ui.paint();
  ui.reopen();
  ui.paint();
  assert.equal(ui.document.activeElement, ui.document.body);
  ui.close(false);
  ui.paint();
  ui.paint();
  assert.equal(ui.document.activeElement, ui.document.body);
});
