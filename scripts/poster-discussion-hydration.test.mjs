import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const compilerOptions = {
  module: ts.ModuleKind.CommonJS,
  target: ts.ScriptTarget.ES2022,
  jsx: ts.JsxEmit.ReactJSX,
};
const compile = (source) => ts.transpileModule(source, { compilerOptions }).outputText;
const discussion = read("src/components/discussion/site-discussion.tsx");
const slotCode = compile(read("src/components/artwork-stage/poster-discussion-slot.tsx"));
const scanCode = compile(`
  ${discussion.match(/const POSTER_DOCK_READY = [^\n]+/)[0]}
  ${discussion.slice(discussion.indexOf("function useSitePictures"), discussion.indexOf("function PictureMarks"))}
  globalThis.scanPictures = useSitePictures;
`);

test("the shared discussion scan waits for the poster slot's local hydration commit", async () => {
  const exports = {};
  runInNewContext(slotCode, {
    exports,
    require: () => ({ jsx: (type, props) => ({ type, props }) }),
  });
  const slot = exports.PosterDiscussionSlot();
  const attributes = new Map();
  assert.equal(slot.props["data-poster-discussion-slot"], true);
  assert.equal(slot.props["data-poster-discussion-ready"], undefined);

  let scan;
  let notify;
  let unmount;
  const events = new EventTarget();
  let pictures = [];
  const dock = {
    hasAttribute: (name) => attributes.has(name),
    setAttribute: (name, value) => attributes.set(name, value),
    removeAttribute: (name) => attributes.delete(name),
  };
  const image = {
    isConnected: true,
    closest(selector) {
      if (selector === ".artwork-stage__aperture") {
        return { closest: () => ({ querySelector: () => dock }) };
      }
      return null;
    },
  };
  const context = {
    document: { body: {}, querySelectorAll: () => [image] },
    window: {
      requestAnimationFrame: (run) => { scan = run; return 1; },
      cancelAnimationFrame() {},
      addEventListener: events.addEventListener.bind(events),
      removeEventListener: events.removeEventListener.bind(events),
    },
    MutationObserver: class {
      constructor(callback) { notify = callback; }
      observe(_, options) {
        assert.ok(options.attributeFilter.includes("data-poster-discussion-ready"));
      }
      disconnect() {}
    },
    discussionPageTarget: () => "page:world",
    discussionImageTarget: async () => "image:current-poster",
    titleOf: () => "現在のポスター",
    sourceOf: () => "/current-poster.webp",
    IMAGE_ANCHOR: "discussion-picture-",
    NO_MARK: "ignore",
    useState: (initial) => [initial, (update) => { pictures = update(pictures); }],
    useEffect: (callback) => { unmount = callback(); },
  };
  runInNewContext(scanCode, context);
  context.scanPictures("/world");
  const runScan = async () => {
    scan();
    await new Promise((resolve) => setImmediate(resolve));
  };
  const notifyRegistration = () => notify([
    { type: "attributes", attributeName: "data-poster-discussion-ready", target: dock },
  ]);

  await runScan();
  assert.equal(pictures.length, 0, "SSR placeholders are not portal or floating targets");

  const dispose = slot.props.ref(dock);
  notifyRegistration();
  await runScan();
  assert.equal(pictures.length, 1);
  assert.equal(pictures[0].dock, dock);
  assert.equal(pictures[0].image, image);
  assert.equal(pictures[0].anchor, "discussion-picture-current-poster~1");

  dispose();
  notifyRegistration();
  await runScan();
  assert.equal(pictures.length, 0, "an unmounted slot stops accepting portal children");

  scan = undefined;
  events.dispatchEvent(new Event("online"));
  assert.equal(typeof scan, "function", "reconnection schedules an image scan");
  await runScan();
  unmount();
  scan = undefined;
  events.dispatchEvent(new Event("online"));
  assert.equal(scan, undefined, "the departed page no longer schedules image scans");
});
