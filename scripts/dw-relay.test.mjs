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
  // One declaration, in a sheet every route keeps. In a route's own sheet it
  // arrived on the page being left and laid all of that page out again.
  const faces = read("src/styles-site-metric-faces.css");
  assert.equal(faces.split(facePath).length, 2);
  assert.match(faces, /font-family: "DW Relay";[\s\S]*?font-display: swap;[\s\S]*?unicode-range: U\+0020-007E;/);
  for (const path of ["src/styles-command-deck-works.css", "src/styles-world-artwork-stage.css"]) {
    const css = read(path);
    assert.doesNotMatch(css, /@font-face/, path);
    assert.match(css, /"DW Relay", var\(--/, path);
  }
  // Saga Cinema's own face, for the same reason.
  assert.match(
    faces,
    /font-family: "Saga Michroma";\s*src: url\("\/saga-cinema-assets\/michroma-latin\.woff2"\) format\("woff2"\);\s*font-display: swap;/,
  );
  const cinema = read("src/components/saga-cinema/saga-cinema.css");
  assert.doesNotMatch(cinema, /@font-face/);
  assert.match(cinema, /--saga-tech:'Saga Michroma'/);
  assert.ok(!read("src/styles-opening-fonts.css").includes(facePath));
});

test("the work marker does not change the tab's accessible name or the no-JS destinations", () => {
  const deck = read("src/components/command-deck/command-deck.tsx");
  assert.match(deck, /href=\{item\.href\}[\s\S]*?role=\{interactive \? "tab" : undefined\}/);
  assert.match(deck, /className="command-deck-work-index" aria-hidden="true"/);
  assert.match(deck, /className="command-deck-scene-ja"/);
});
