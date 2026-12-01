import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

// Opening brush-up (2026-12-02). Two small fixes to the finished title:
// upright screens drop the ghost wordmark that only smudged the logo's foot,
// and SKIP leaves the accessibility tree once it has faded out, so a screen
// reader meets ENTER THE WORLD without a dead スキップ before it.

const read = async (path) =>
  (await readFile(new URL(`../${path}`, import.meta.url), "utf8")).replaceAll("\r\n", "\n");

test("upright screens hide the ghost wordmark; landscape keeps it", async () => {
  const css = await read("src/styles-opening-elevation.css");
  assert.match(
    css,
    /@media \(orientation: portrait\) \{\s*\.cine-editorial-word \{\s*visibility: hidden;\s*\}\s*\}/,
  );
  // Landscape still draws the outlined trace at rest.
  assert.match(css, /\.is-complete \.cine-editorial-word b \{\s*opacity: 0\.08;\s*\}/);
  // The ghost word is ornament only: it stays out of the accessibility tree.
  const title = await read("src/components/cinematic/title-sequence.tsx");
  assert.match(title, /<div className="cine-editorial-word" aria-hidden="true">/);
});

test("SKIP is hidden from assistive tech once the title holds or dives", async () => {
  const title = await read("src/components/cinematic/title-sequence.tsx");
  const start = title.indexOf('className="cine-ghost cine-skip"');
  assert.notEqual(start, -1);
  const skip = title.slice(start, title.indexOf("</button>", start));
  assert.match(skip, /disabled=\{phase !== "playing"\}/);
  assert.match(
    skip,
    /aria-hidden=\{phase === "complete" \|\| phase === "diving" \? true : undefined\}/,
  );
  // Still named and keyed for the whole time it can be pressed.
  assert.match(skip, /aria-label="オープニングをスキップ"/);
  assert.match(skip, /aria-keyshortcuts="Escape Enter Space S"/);
});
