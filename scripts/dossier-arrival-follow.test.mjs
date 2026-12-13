import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { settleArrivalsOnScroll } from "../src/lib/dossier-arrival-follow.ts";

const loadGate = readFileSync(new URL("../src/components/route-scroll-guards.tsx", import.meta.url), "utf8");

// A document with the arrival's animations at given page positions.
function fakeView({ scrollY = 0, innerHeight = 844, animations }) {
  const timeline = {};
  const listeners = new Map();
  const finished = [];
  let now = 1000;
  const doc = {
    timeline,
    getAnimations: () =>
      animations.map((a) => ({
        animationName: a.name,
        timeline: a.timeline ?? timeline,
        playState: "running",
        effect: {
          pseudoElement: a.pseudo ?? null,
          getComputedTiming: () => ({ iterations: a.iterations ?? 1 }),
          target: {
            closest: (selector) => (selector === "main.manager-page" && !a.outside ? {} : null),
            getBoundingClientRect: () => ({ top: a.top - view.scrollY }),
          },
        },
        finish: () => finished.push(a.name + "@" + a.top),
      })),
  };
  const view = {
    document: doc,
    scrollY,
    innerHeight,
    performance: { now: () => now },
    addEventListener: (type, fn) => listeners.set(type, fn),
    removeEventListener: (type) => listeners.delete(type),
  };
  return {
    view,
    finished,
    listeners,
    scrollTo(y, at) {
      view.scrollY = y;
      if (at !== undefined) now = at;
      listeners.get("scroll")?.();
    },
  };
}

test("the first scroll finishes what lay below the first screen, nothing else", () => {
  const page = fakeView({
    animations: [
      { name: "dm-arrive-name", top: 500 }, // in the opening
      { name: "dm-arrive-panel", top: 930 }, // below the fold
      { name: "dm-arrive-row", top: 811 }, // a sliver above the fold (48px)
      { name: "dm-arrive-row", top: 1000 },
      { name: "dm-depth-push", top: 1000, timeline: {} }, // the scroll's own
      { name: "ring-link-lift-text", top: 1000 }, // the chain's, another family
      { name: "dm-arrive-edge", top: 1000, pseudo: "::after" },
      { name: "dm-arrive-scan", top: 1000, iterations: Infinity },
      { name: "dm-arrive-rise", top: 1000, outside: true },
    ],
  });
  settleArrivalsOnScroll(page.view);
  assert.deepEqual(page.finished, []);
  page.scrollTo(15, 1020);
  assert.deepEqual(page.finished, [
    "dm-arrive-panel@930",
    "dm-arrive-row@811",
    "dm-arrive-row@1000",
  ]);
});

test("it measures from where the scroll began, throttles, and stops after its window", () => {
  const page = fakeView({ animations: [{ name: "dm-arrive-row", top: 900 }] });
  settleArrivalsOnScroll(page.view);
  page.scrollTo(30, 1010);
  assert.equal(page.finished.length, 1);
  page.scrollTo(60, 1050); // inside the 100 ms step
  assert.equal(page.finished.length, 1);
  page.scrollTo(90, 1120);
  assert.equal(page.finished.length, 2);
  page.scrollTo(120, 7000); // past the five seconds
  assert.equal(page.finished.length, 2);
  assert.equal(page.listeners.has("scroll"), false);
});

test("a reader who scrolled the server-rendered page is served when it hydrates", () => {
  const page = fakeView({ scrollY: 300, animations: [{ name: "dm-arrive-row", top: 1100 }] });
  settleArrivalsOnScroll(page.view);
  assert.deepEqual(page.finished, ["dm-arrive-row@1100"]);
});

test("the route guard hands a first mount's own scroll back to the reader and wires the settle", () => {
  assert.match(loadGate, /const firstMount = previousPathname\.current === null;/);
  assert.match(
    loadGate,
    /if \(firstMount && window\.scrollY > 1\) \{\s*userInteracted = true;\s*stopResetting\(\);\s*return;\s*\}\s*window\.scrollTo\(\{ top: 0, left: 0, behavior: "auto" \}\);/,
  );
  assert.match(
    loadGate,
    /useEffect\(\(\) => \{\s*if \(!DETAIL_ROUTE\.test\(pathname\)\) return;\s*return settleArrivalsOnScroll\(\);\s*\}, \[pathname\]\);/,
  );
});
