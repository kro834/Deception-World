// The ring helper's scroll path (2026-11-29, im-perf). Every write to the
// document in a scrolled frame restyles, repaints and commits the page, so the
// helper keeps its writes to the least that is visible: the progress ring is
// written in the scroll event (before the page's frame callbacks flush
// anything), and the scroll bounce reaches only the elements near the screen.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const helper = readFileSync(new URL("../src/lib/ring-motion.js", import.meta.url), "utf8");
const code = helper.replace(/^\s*\/\/.*$/gm, "");

const bodyOf = (name) => {
  const start = code.indexOf(`const ${name} = `);
  assert.ok(start >= 0, `${name} exists`);
  const open = code.indexOf("{", code.indexOf("=>", start));
  let depth = 0;
  for (let i = open; i < code.length; i += 1) {
    if (code[i] === "{") depth += 1;
    else if (code[i] === "}" && --depth === 0) return code.slice(open, i + 1);
  }
  throw new Error(`${name} is not closed`);
};

test("the scroll event writes the progress ring itself, and asks for a frame only to settle a spring", () => {
  const onScroll = bodyOf("onScroll");
  assert.match(onScroll, /writeProgress\(\)/);
  // No frame callback is asked for on a page with no bouncing element to step.
  assert.match(onScroll, /if \(bounceElements\.length \|\| wroteKick\) frame = view\.requestAnimationFrame\(tick\)/);
  assert.doesNotMatch(onScroll, /rings\.length/);
  // The frame callback no longer rewrites the progress each frame: only a ring the page added.
  const tick = bodyOf("tick");
  assert.match(tick, /if \(rings === null\) writeProgress\(\)/);
});

test("the scroll bounce is written only to the bouncing elements near the screen", () => {
  const writeKick = bodyOf("writeKick");
  assert.match(writeKick, /for \(const el of bounceNear\)/);
  assert.doesNotMatch(writeKick.replace(/removeProperty[^;]*;/, ""), /bounceElements\[i\]\)\.style\.setProperty/);
  // Near means half a screen around the viewport, by an observer of its own.
  assert.match(code, /bounceIO = new view\.IntersectionObserver/);
  assert.match(code, /rootMargin: "50% 0px"/);
  // Every element the spring wrote is cleared when it rests.
  assert.match(writeKick, /value === null/);
  assert.match(writeKick, /bounceElements\[i\]\)\.style\.removeProperty\("--ring-kick"\)/);
  // New ring-bounce elements join the observer through the same single query as the enters and glass rings.
  assert.match(code, /const found =/);
  assert.match(code, /if \(el\.matches\(BOUNCE_SELECTOR\)\) bounceIO\.observe\(el\)/);
  assert.match(code, /bounceIO\.disconnect\(\)/);
});
