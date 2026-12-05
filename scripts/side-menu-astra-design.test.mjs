import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const read = (file) => readFileSync(new URL("../" + file, import.meta.url), "utf8");
const ringChrome = read("src/styles-ring-chrome.css");
const worldChrome = read("src/components/world/world-chrome.tsx");
const stripped = ringChrome.replace(/\/\*[\s\S]*?\*\//g, "");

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
    /:where\(html:not\(\[data-button-style="liquid"\]\)\)[\s\S]*?\.side-panel-links\s*> fieldset\s*> button\[aria-pressed="true"\]/,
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
