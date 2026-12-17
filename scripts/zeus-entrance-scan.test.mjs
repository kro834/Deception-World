// The ZEUS button's look at the animations under its candidate spots
// (2026-11-29, im-perf). Blink lists the document's animations directly and
// only their targets are measured; every other engine keeps the walk over the
// page's elements (WebKit crashed sorting document.getAnimations()).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";

const source = readFileSync(new URL("../src/components/zeus-button.tsx", import.meta.url), "utf8");
const start = source.indexOf("function spotAnimations(");
const body = source.slice(start, source.indexOf("function readEntrance(", start));

test("Blink asks for the document's animations and measures their targets only", () => {
  assert.match(source, /const blinkAnimationList = \(\) =>/);
  // Chrome, Edge and Samsung Internet; never the iOS browsers (WebKit under their own names).
  assert.match(source, /\\bChrome\\\/\\d\+\/\.test\(navigator\.userAgent\)/);
  assert.match(source, /CriOS\|FxiOS\|EdgiOS\|OPiOS/);
  const blink = body.slice(body.indexOf("if (blinkAnimationList())"), body.indexOf("for (const element of body.querySelectorAll"));
  assert.match(blink, /for \(const animation of document\.getAnimations\(\)\)/);
  // An element's own list leaves pseudo-elements out; so does this one.
  assert.match(blink, /effect\.pseudoElement/);
  // The button's own animations and anything outside the body are not the page's words.
  assert.match(blink, /target === button \|\| button\.contains\(target\) \|\| !body\.contains\(target\)/);
  assert.match(blink, /meetsAny\(target\.getBoundingClientRect\(\), zones\)/);
  assert.doesNotMatch(blink, /querySelectorAll/);
});

test("other engines keep the walk over the elements under the spots", () => {
  assert.match(body, /for \(const element of queryNear\(document, "\*"\)\) \{/);
  assert.match(body, /found\.push\(\.\.\.element\.getAnimations\(\)\)/);
});

// 2026-12-17: World holds over 430 scroll-driven animations. The box of each
// one's target was read before readEntrance threw the animation away.
function scan(text, animations) {
  const button = { contains: () => false };
  const timeline = { kind: "document" };
  const document = { body: { contains: () => true, querySelectorAll: () => [] }, timeline };
  const reads = [];
  class Element {}
  document.getAnimations = () =>
    animations.map(({ name, clock, playState, left = 400, top = 0 }) => {
      const target = new Element();
      target.getBoundingClientRect = () => {
        reads.push(name);
        return { left: 0, right: 100, top, bottom: top + 40 };
      };
      return {
        timeline: clock ? timeline : { kind: "view" },
        playState,
        currentTime: 0,
        playbackRate: 1,
        effect: {
          target,
          pseudoElement: null,
          getComputedTiming: () => ({ endTime: left }),
          getKeyframes: () => [{ opacity: 0 }, { opacity: 1 }],
        },
      };
    });
  const exports = {};
  const code = ts.transpileModule(
    `${text}\nexports.remaining = readEntrance(button, [{ left: 0, right: 80, top: 0, bottom: 80 }]);`,
    { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } },
  ).outputText;
  runInNewContext(code, {
    exports,
    button,
    document,
    Element,
    navigator: { userAgent: "Mozilla/5.0 Chrome/158.0.0.0 Safari/537.36" },
  });
  return { remaining: exports.remaining, reads };
}

test("only running, clock-timed animations are measured, with the same answer", () => {
  const first = source.indexOf("const meetsAny =");
  const text =
    source.slice(first, source.indexOf("/* A sandboxed frame", first)) +
    source.slice(
      source.indexOf("const ZEUS_ENTRANCE_MAX_MS"),
      source.indexOf("/* The glyph boxes of the words inside"),
    );
  const filter =
    /\n[^\n]*if \(animation\.timeline !== document\.timeline \|\| animation\.playState !== "running"\) continue;/;
  assert.match(text, filter);
  const page = [
    { name: "a card's scroll-driven reveal", clock: false, playState: "running", left: 900 },
    { name: "a finished title", clock: true, playState: "finished", left: 900 },
    { name: "a paused loop", clock: true, playState: "paused", left: 900 },
    { name: "a title still arriving", clock: true, playState: "running", left: 420 },
    { name: "a row arriving elsewhere", clock: true, playState: "running", left: 700, top: 500 },
  ];
  const now = scan(text, page);
  const before = scan(text.replace(filter, ""), page);
  assert.equal(now.remaining, 420);
  assert.equal(now.remaining, before.remaining);
  assert.deepEqual([...new Set(now.reads)], ["a title still arriving", "a row arriving elsewhere"]);
  assert.ok(before.reads.includes("a card's scroll-driven reveal"));
});

// 2026-12-17: every pause in scrolling ran four selector queries over the whole
// page (Dream: 11 600 elements), and WebKit's walk read the box of each one,
// which laid out the acts the browser had skipped. The long record sections of
// World and Dream are left out while they are well off the screen.
function page({ tag = "body > main", records = [".world-annex"] } = {}) {
  const log = [];
  class Part {
    constructor(name, { top = 0, height = 100, record = false, holds = [] } = {}) {
      Object.assign(this, { name, top, height, record, holds, children: [] });
    }
    matches(selector) {
      return selector.includes(records[0]) ? this.record : selector === "*";
    }
    getBoundingClientRect() {
      return { top: this.top, bottom: this.top + this.height };
    }
    querySelectorAll() {
      log.push(this.name);
      return this.holds;
    }
  }
  const main = new Part("main");
  main.children = [
    new Part("menu", { top: -9000, holds: ["menu link"] }),
    new Part("read long ago", { top: -5000, record: true, holds: ["old link"] }),
    new Part("just left", { top: -300, record: true, holds: ["left link"] }),
    new Part("on screen", { top: 0, height: 4000, record: true, holds: ["link"] }),
    new Part("still far below", { top: 4000, record: true, holds: ["far link"] }),
    new Part("a saga's section", { top: 9000, holds: ["pinned control"] }),
  ];
  const footer = new Part("footer", { top: 9100, holds: ["footer link"] });
  const body = new Part("body");
  body.children = [new Part("skip link"), main, footer];
  const document = {
    documentElement: new Part("html"),
    body,
    querySelector: (selector) => (selector === tag ? main : null),
    querySelectorAll: () => ["the whole page"],
  };
  const exports = {};
  const at = source.indexOf("const ZEUS_RECORD_SECTION");
  const text = source.slice(at, source.indexOf("/* Words that are not drawn", at));
  runInNewContext(
    ts.transpileModule(`${text}\nexports.queryNear = queryNear;`, {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    { exports, document, window: { innerHeight: 844 } },
  );
  const query = (root, selector) =>
    Array.from(exports.queryNear(root, selector), (part) => part.name ?? part);
  return { document, log, query };
}

test("a settle asks every part of the page but the record sections well off the screen", () => {
  const { document, log, query } = page();
  assert.deepEqual(query(document, "a"), ["menu link", "left link", "link", "pinned control", "footer link"]);
  assert.deepEqual(log, ["skip link", "menu", "just left", "on screen", "a saga's section", "footer"]);
  // The walk's "*" also meets the parts themselves, in document order, and the
  // class list the avoidance rules are narrowed by needs <html>'s and <body>'s.
  assert.deepEqual(query(document, "*").slice(0, 7), ["html", "body", "skip link", "main", "menu", "menu link", "just left"]);
});

test("a dialog, or a page without those sections, is asked whole", () => {
  const { document, query } = page();
  assert.deepEqual(query({ querySelectorAll: () => ["a row of the sheet"] }, "a"), ["a row of the sheet"]);
  assert.deepEqual(query(page({ tag: "none" }).document, "a"), ["the whole page"]);
  const plain = page({ records: [".nothing"] });
  assert.deepEqual(plain.query(plain.document, "a"), ["the whole page"]);
  assert.ok(document);
});
