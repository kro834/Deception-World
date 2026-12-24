import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { poppedOntoShownEntry, watchShownEntryPops } from "../src/lib/route-initial-hash-scroll.js";

const entry = (href, key) => ({
  href,
  hash: href.includes("#") ? href.slice(href.indexOf("#")) : "",
  state: { __TSR_key: key },
});

function history(location) {
  const subscribers = new Set();
  return {
    location,
    subscribers,
    subscribe(subscriber) {
      subscribers.add(subscriber);
      return () => subscribers.delete(subscriber);
    },
    move(type, next) {
      for (const subscriber of subscribers) subscriber({ action: { type }, location: next });
    },
  };
}

test("only a pop onto the entry on screen leaves the jump to the browser", () => {
  const moves = history(entry("/library", "a"));
  const stop = watchShownEntryPops(moves);
  const after = (type, href, key) => (moves.move(type, entry(href, key)), poppedOntoShownEntry());

  assert.equal(after("GO", "/library#inquiry", "b"), false, "the first press is a new entry");
  assert.equal(after("GO", "/library#inquiry", "b"), true, "the second press");
  assert.equal(after("GO", "/library#inquiry", "b"), true, "and the third");
  assert.equal(after("BACK", "/library", "a"), false, "Back restores the reader's place");
  assert.equal(after("FORWARD", "/library#inquiry", "b"), false, "and so does Forward");
  assert.equal(after("BACK", "/library#inquiry", "c"), false, "another entry at the same address");
  assert.equal(after("GO", "/library#inquiry", "c"), true);
  assert.equal(after("PUSH", "/world", "d"), false, "a navigation ends it");
  assert.equal(after("GO", "/world", "d"), false, "a resumed page with no section keeps its place");
  assert.equal(after("REPLACE", "/world", "d"), false);

  after("GO", "/world#riders", "e");
  assert.equal(after("GO", "/world#riders", "e"), true);
  stop();
  assert.equal(poppedOntoShownEntry(), false);
  assert.equal(moves.subscribers.size, 0);
});

test("the router asks before it restores, on every page", () => {
  const read = (name) => readFileSync(new URL(`../src/${name}`, import.meta.url), "utf8");
  assert.match(read("router.tsx"), /scrollRestoration:[\s\S]*?!poppedOntoShownEntry\(\)[\s\S]*?scrollRestorationBehavior/);
  assert.match(read("routes/__root.tsx"), /watchShownEntryPops\(history\)[\s\S]*<RepeatedSectionLinks \/>/);
});
