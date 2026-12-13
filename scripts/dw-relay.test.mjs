import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";

const read = (path) => readFileSync(new URL("../" + path, import.meta.url), "utf8");
const facePath = "/fonts/dw-relay.woff2";

test("DW Relay is a small, self-hosted WOFF2 display asset", () => {
  const font = readFileSync(new URL(".." + "/public" + facePath, import.meta.url));
  assert.equal(font.toString("ascii", 0, 4), "wOF2");
  assert.equal(font.readUInt32BE(8), font.length);
  assert.ok(font.length <= 4096);
  for (const path of ["src/styles-command-deck-works.css", "src/styles-world-artwork-stage.css"]) {
    const css = read(path);
    assert.equal(css.split(facePath).length, 2, path);
    assert.match(css, /font-family: "DW Relay";[\s\S]*?font-display: swap;[\s\S]*?unicode-range: U\+0020-007E;/);
  }
  assert.ok(!read("src/styles-opening-fonts.css").includes(facePath));
});

test("the work marker does not change the tab's accessible name or the no-JS destinations", () => {
  const deck = read("src/components/command-deck/command-deck.tsx");
  assert.match(deck, /href=\{item\.href\}[\s\S]*?role=\{interactive \? "tab" : undefined\}/);
  assert.match(deck, /className="command-deck-work-index" aria-hidden="true"/);
  assert.match(deck, /className="command-deck-scene-ja"/);
});
