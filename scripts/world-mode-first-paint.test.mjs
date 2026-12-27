import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { startsInWorldMode } from "../src/lib/route-family.js";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const files = (dir, extension) =>
  readdirSync(new URL(`../${dir}`, import.meta.url), { recursive: true })
    .filter((name) => extension.test(name))
    .map((name) => `${dir}/${name.replaceAll("\\", "/")}`);

// Every component that calls useWorldMode(), and where it is served.
const PAGES = {
  "src/components/dream-chapter/dream-chapter.tsx": ["/dream-chapter"],
  "src/components/ex-saga-driver/ex-saga-driver.tsx": ["/ex-saga-driver"],
  "src/components/extreme-saga/extreme-saga.tsx": ["/extreme-saga"],
  "src/components/far-from-saga/far-from-saga.tsx": ["/far-from-saga"],
  "src/components/final-stage/final-stage.tsx": ["/final-stage"],
  "src/components/final-stage/sweet-war.tsx": ["/final-stage"],
  "src/components/gallery-tours/tours-page.tsx": ["/gallery-tours"],
  "src/components/gallery/gallery-page.tsx": ["/gallery", "/gallery/"],
  "src/components/illusionculum-saga/illusionculum-saga.tsx": ["/illusionculum-saga"],
  "src/components/library/library-page.tsx": ["/library"],
  "src/components/meta-unitas-saga/meta-unitas-saga.tsx": ["/meta-unitas-saga"],
  "src/components/rexonance-saga/rexonance-saga.tsx": ["/rexonance-saga"],
  "src/components/saga-cinema/saga-cinema.tsx": ["/saga-cinema"],
  "src/components/search/search-page.tsx": ["/search"],
  "src/components/teloboros-saga/teloboros-saga.tsx": ["/rexonance-saga-s-quasar"],
  "src/components/transformation-lab/transformation-lab.tsx": ["/transformation-lab"],
  "src/components/world-map/world-map.tsx": ["/world-map", "/World-Map"],
  "src/components/world/dante-page.tsx": ["/characters/dante"],
  "src/components/world/episode-page.tsx": ["/world/ep/01", "/world/ep/06/"],
  "src/components/world/lejas-page.tsx": ["/managers/lejas"],
  "src/components/world/manager-stub.tsx": ["/managers/zeus", "/managers/opus"],
  "src/components/world/related-page.tsx": ["/characters/luna", "/characters/terra"],
  "src/components/world/rider-page.tsx": ["/riders/saga", "/riders/cipher"],
  "src/components/world/yoake-mamori-page.tsx": ["/characters/yoake-mamori"],
  "src/routes/form-archive.tsx": ["/form-archive"],
  // Its own head script does it, on client-side arrivals too.
  "src/components/world/world-home.tsx": [],
};

test("the server marks exactly the pages that use World mode", () => {
  const callers = files("src", /\.tsx$/).filter((path) =>
    /^\s*useWorldMode\(\);/m.test(read(path)),
  );
  assert.deepEqual(callers.toSorted(), Object.keys(PAGES).toSorted());
  for (const path of Object.values(PAGES).flat()) assert.equal(startsInWorldMode(path), true, path);
  for (const path of ["/", "/world", "/exhibition", "/login", "/download", "/staff-registration"])
    assert.equal(startsInWorldMode(path), false, path);

  const root = read("src/routes/__root.tsx");
  assert.match(
    root,
    /import\.meta\.env\.SSR && found && startsInWorldMode\(pathname\)\s*\? \{ "data-mode": "world", "data-mode-origin": "prepaint" \}/,
    "in the server's markup only, and not on the missing-record page",
  );
});

test("a rule for the page before its script still applies while the mode is the server's", () => {
  let rules = 0;
  for (const path of files("src", /\.css$/)) {
    const css = read(path).replace(/\/\*[\s\S]*?\*\//g, "");
    for (const [selector] of css.matchAll(/html[^\s{,]*:not\([^)]*\[data-mode[^{]*/g)) {
      rules += 1;
      assert.match(selector, /^html:is\(:not\(\[data-mode[^)]*\), \[data-mode-origin\]\)/, path);
    }
  }
  assert.equal(rules, 3, "the fail-open scroller and the map's two");
});

test("a page whose targets carry their own bar offset takes World's root padding off by family", () => {
  // Not by an attribute its script sets: a direct link lands before that.
  for (const path of ["src/styles-dream-chapter.css", "src/styles-final-stage-elevation.css"])
    assert.match(
      read(path),
      /\nhtml\[data-mode="world"\]\[data-family="(?:dream|special)"\][^{,]*\{\s*scroll-padding-top: 0;/,
      path,
    );
});

test("World mode leaves the document the only scroller, so sticky bars stay", () => {
  // `hidden` on <body> under a scrolling <html> makes <body> a scroll container
  // that never scrolls; whatever sticks inside it leaves with the page.
  const css = read("src/styles-world-addon.css");
  const [, body] = /\nhtml\[data-mode="world"\] body \{([^}]*)\}/.exec(css);
  assert.match(body, /overflow-x: hidden;[\s\S]*overflow-x: clip;\s*overflow-y: visible;/);
});
