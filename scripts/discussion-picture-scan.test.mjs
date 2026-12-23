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

test("a returning discussion selects only its own occurrence in an episode strip", async () => {
  const matcher = ts.transpileModule(
    source.slice(source.indexOf("async function episodePictureTab"), source.indexOf("function SiteDiscussion(")),
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  const root = {
    Node: { DOCUMENT_POSITION_FOLLOWING: 4 },
    discussionImageTarget: async (src) => {
      if (src === "offline") throw new Error("offline");
      return src === "poster-thumb" ? "image:poster" : null;
    },
  };
  runInNewContext(code + matcher + "\nglobalThis.findTab = episodePictureTab;", root);
  const image = (src) => ({
    isConnected: true, closest: () => null, getAttribute: () => src,
    compareDocumentPosition: () => 4,
  });
  const cover = { image: image("cover"), source: "cover", target: "image:poster" };
  const tab = { querySelector: () => image("poster-thumb") };
  const panel = { closest: () => null };
  const strip = {
    parentElement: { querySelector: () => panel },
    querySelectorAll: () => [{ querySelector: () => image("offline") }, tab],
  };
  const episode = { querySelectorAll: () => [strip] };
  const lookup = (anchor) => root.findTab(episode, "discussion-picture-" + anchor, [cover]);
  assert.equal(await lookup("poster~2"), tab);
  for (const invalid of ["poster", "poster~0", "poster~1", "poster~3", "other~2", "poster~2?"])
    assert.equal(await lookup(invalid), undefined);
  cover.image.isConnected = false;
  assert.equal(await lookup("poster~1"), tab);
  panel.closest = () => ({ hidden: true });
  assert.equal(await lookup("poster~1"), undefined);
});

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

test("a delayed picture return ignores a lone modifier or composition, but yields to navigation", async () => {
  const start = source.indexOf("  useEffect(() => {\n    let live = true;", source.indexOf("function SiteDiscussion("));
  const end = "}, [pictures, open]);";
  const finish = source.indexOf(end, start);
  assert.ok(start >= 0 && finish > start);
  const effect = ts.transpileModule(
    source.slice(source.indexOf("async function episodePictureTab"), source.indexOf("function SiteDiscussion(")) +
      "\nglobalThis.mount = (pictures) => {" + source.slice(start, finish + end.length) + "};",
    { compilerOptions: { target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  const anchor = "discussion-picture-episode-still~1";
  const src = "/episodes/07/still-01.webp";
  const picture = {
    anchor, source: src, target: "image:episode-still",
    image: { isConnected: true, getAttribute: () => src, closest: () => null, scrollIntoView() {} },
  };
  for (const [key, expected] of [
    ["Shift", 1], ["Control", 1], ["Meta", 1], ["Alt", 1], ["CapsLock", 1],
    ["Process", 1], ["IME", 1], ["Escape", 0], ["Tab", 0], ["ArrowRight", 0],
  ]) {
    let frame, dispose, opens = 0;
    const window = Object.assign(new EventTarget(), {
      location: { hash: "#" + anchor },
      requestAnimationFrame(callback) { frame = callback; return 1; },
      cancelAnimationFrame() {},
    });
    const context = {
      window, AbortController, restoredHash: { current: "" },
      document: { querySelector: () => ({ querySelectorAll: () => [] }) },
      open() { opens++; },
      setActive() {},
      useEffect(fn) { dispose = fn(); },
    };
    runInNewContext(code + effect, context);
    context.mount([]);
    frame();
    window.dispatchEvent(Object.assign(new Event("keydown"), {
      key, isComposing: key === "Process", keyCode: key === "IME" ? 229 : 0,
    }));
    dispose();
    context.mount([picture]);
    frame();
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(opens, expected, key);
    dispose();
  }
});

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
    PlateSheet: "sheet",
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
