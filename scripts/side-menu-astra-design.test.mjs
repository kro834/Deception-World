import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const ringChrome = read("src/styles-ring-chrome.css");
const worldChrome = read("src/components/world/world-chrome.tsx");
const stripped = ringChrome.replace(/\/\*[\s\S]*?\*\//g, "");

test("a dial turn keeps the new destinations legible throughout their stagger", () => {
  for (const name of ["cascade-x", "cascade-y", "scene-unfold"]) {
    const block = stripped.split("@keyframes w16-orbit-" + name + " {")[1]?.split("}")[0];
    assert.ok(block, "expected menu transition " + name);
    const opacity = Number(/opacity:\s*([\d.]+)/.exec(block)?.[1]);
    assert.ok(opacity >= 0.75, `${name} starts blank or too faint`);
  }
});

test("orbital chamber awakens sticky zero-height astrolabe depth rings without adding grid rows", () => {
  assert.match(
    stripped,
    /html body #site-side-panel#site-side-panel#site-side-panel#site-side-panel\[data-orbit-menu\]\s*> \.side-panel-depth\s*\{[^}]*position:\s*sticky;[^}]*grid-area:\s*1 \/ 1 \/ 2 \/ -1;[^}]*height:\s*0;[^}]*pointer-events:\s*none;/,
  );
  assert.match(
    stripped,
    /> \.side-panel-depth\s*> i:nth-child\(1\)\s*\{[^}]*width:\s*calc\(var\(--orbit-r\) \* 2 \+ var\(--orbit-disc\) \+ 30px\);/,
  );
  assert.match(
    stripped,
    /@media[^{]*prefers-reduced-transparency:\s*reduce[\s\S]*?> \.side-panel-depth\s*\{\s*display:\s*none;/,
  );
  assert.match(
    stripped,
    /@media \(forced-colors:\s*active\)[\s\S]*?> \.side-panel-depth\s*\{\s*display:\s*none !important;/,
  );
});

test("chronograph planet dial, record monograph cards, iPhone 2x2 override order, and saga filaments hold", () => {
  assert.match(
    stripped,
    /\.command-atlas-index::before\s*\{[^}]*padding:\s*1\.25px;[^}]*background:\s*conic-gradient\(/,
  );
  const deskRecordImg = stripped.indexOf("width: 72px;");
  const iphoneTallRecordImg = stripped.indexOf("grid-template: clamp(48px, 8dvh, 74px) auto / minmax(0, 1fr);");
  assert.ok(
    deskRecordImg > 0 && iphoneTallRecordImg > deskRecordImg,
    "tall-portrait iPhone 2x2 record layout remains later in cascade than desktop widescreen monograph frame",
  );
  assert.match(
    stripped,
    /a\.command-atlas-record\[href="\/ex-saga-driver"\]:not\(\[aria-current\]\)/,
  );
  assert.match(
    stripped,
    /\.side-panel-links\s*> fieldset\s*> button\[aria-pressed="true"\]/,
  );
});

test("desktop orbital curve alignment includes group kickers and preserves iPhone edge swipe", () => {
  assert.match(worldChrome, /watchSideMenuEdgeSwipe/);
  assert.match(
    worldChrome,
    /\.side-panel-group > p[\s\S]*?\.side-panel-group \.command-atlas-scene/,
  );
  assert.match(
    stripped,
    /#site-side-panel#site-side-panel#site-side-panel#site-side-panel\[data-orbit-menu\]\s*> \.side-panel-group\s*> p\s*\{[^}]*translate:\s*var\(--orbit-hug, 0px\) 0;/,
  );
  assert.doesNotMatch(stripped, /w13-orbit-link-cascade|w13-orbit-panel-bloom/);
  assert.doesNotMatch(stripped, /translate:\s*4px -2px;/);
});

// Owner, 2026-12-17 (「全てやって」), under the 2026-10-23 / 2026-11-20 rule
// (no secondary labels; the layout explains itself): the STORIES dock lost
// its English heading, its three descriptors and its English tail. Its three
// links, their words and the landmark's name stay; one rail with a node per
// row carries the order instead.
test("the chronology dock keeps its three ways in and explains them by layout alone", () => {
  const dock = worldChrome.match(/<nav className="command-atlas-chrono-dock[\s\S]*?<\/nav>/)?.[0] ?? "";
  assert.match(dock, /aria-label="正史時系列と最新章への直行"/);
  assert.doesNotMatch(dock, /CHRONOLOGY|LATEST(?!_PUBLISHED)|Resist Despair|<small>|command-atlas-chrono-heading/);
  assert.deepEqual(
    [...dock.matchAll(/<strong>([^<]+)<\/strong>/g)].map((match) => match[1]),
    ["CASE 6「零れる」", "アザト事変 記録照合", "{LATEST_PUBLISHED_EPISODE.label}を開く"],
  );
  assert.deepEqual(
    [...dock.matchAll(/data-chrono-tone="([a-z]+)"/g)].map((match) => match[1]),
    ["dream", "azato", "arrival"],
  );
  assert.deepEqual(
    [...dock.matchAll(/hash="([^"]+)"/g)].map((match) => match[1]),
    ["dream-case-6", "wa-person-azato"],
  );
  assert.match(dock, /to=\{LATEST_PUBLISHED_EPISODE\.href\}/);
  // The rail and its nodes are paint that takes no input, joined across rows.
  assert.match(
    stripped,
    /\.command-atlas-chrono-step::before,\s*\.command-atlas-chrono-step::after \{[^}]*pointer-events: none;/,
  );
  assert.match(stripped, /\.command-atlas-chrono-step::before \{[^}]*bottom: calc\(-1px - var\(--chrono-gap, 8px\)\);/);
  assert.match(stripped, /\.command-atlas-chrono-step:first-child::before \{\s*top: 50%;/);
  assert.match(stripped, /\.command-atlas-chrono-step:last-child::before \{\s*bottom: 50%;/);
  assert.match(stripped, /> \.command-atlas-chrono-dock \{[^}]*gap: var\(--chrono-gap\);/);
  assert.doesNotMatch(stripped, /command-atlas-chrono-heading|command-atlas-chrono-step > small/);
  // A hovered row no longer slides off its rail.
  assert.doesNotMatch(stripped, /\.command-atlas-chrono-step:hover:not\(:active\) \{\s*translate:/);
});
