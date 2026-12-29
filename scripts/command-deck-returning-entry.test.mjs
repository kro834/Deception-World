import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { runInNewContext } from "node:vm";
import { RETURNING_WORLD_ENTRY_SCRIPT, WORLD_ENTRY_KEY, rememberWorldEntry } from "../src/lib/command-deck-mode.ts";

function redirects({ path = "/", search = "", hash = "", ready = "loading", type = "navigate", seen = "1", denied = false, referrer = "" } = {}) {
  const moved = [];
  const origin = "https://deception-world.vercel.app";
  runInNewContext(RETURNING_WORLD_ENTRY_SCRIPT, {
    document: { readyState: ready, referrer },
    performance: { getEntriesByType: () => type ? [{ type }] : [] },
    URL,
    window: {
      location: { pathname: path, search, hash, origin, replace: (to) => moved.push(to) },
      get localStorage() {
        if (denied) throw new Error("storage disabled");
        return { getItem: (key) => key === WORLD_ENTRY_KEY ? seen : null };
      },
    },
  });
  return moved;
}

test("first visit stays at works; returning direct visits and reloads go straight to World", () => {
  assert.deepEqual(redirects({ seen: null }), []);
  assert.deepEqual(redirects({ seen: "invalid" }), []);
  assert.deepEqual(redirects(), ["/world"]);
  assert.deepEqual(redirects({ type: "reload" }), ["/world"]);
});

test("preserve explicit views, direct chapter links, history and navigation from inside the site", () => {
  for (const options of [
    { search: "?view=works" }, { search: "?opening=1" }, { search: "?opening-audit" },
    { search: "?other=1" }, { hash: "#riders" }, { path: "/world" },
    { path: "/world/ep/07" }, { type: "back_forward" }, { ready: "complete" },
    { type: null }, { referrer: "https://deception-world.vercel.app/world" },
  ]) assert.deepEqual(redirects(options), [], JSON.stringify(options));
});

test("storage being blocked must not break either page", () => {
  assert.deepEqual(redirects({ denied: true }), []);
  assert.doesNotThrow(() => rememberWorldEntry({ setItem() { throw new Error("denied"); } }));
  const writes = [];
  rememberWorldEntry({ setItem: (...args) => writes.push(args) });
  assert.deepEqual(writes, [[WORLD_ENTRY_KEY, "1"]]);
});

test("both staff registration links open the dashboard with no referrer", () => {
  const registration = readFileSync(new URL("../src/routes/staff-registration.tsx", import.meta.url), "utf8");
  assert.match(registration, /"Referrer-Policy": "no-referrer"/u);
  const links = [...registration.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gu)]
    .filter(([, , content]) => /ホーム[にへ]戻る/u.test(content));
  assert.equal(links.length, 2);
  for (const [, href] of links) {
    const { pathname: path, search, hash } = new URL(href, "https://deception-world.vercel.app");
    assert.equal(path, "/");
    assert.deepEqual(redirects({ path, search, hash }), [], href);
    assert.equal(search, "?view=works");
  }
});

test("returning check is attached to the dashboard head; successful World mount saves the marker", () => {
  const home = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
  const world = readFileSync(new URL("../src/components/world/world-home.tsx", import.meta.url), "utf8");
  assert.match(home, /scripts:\s*\[\s*\{\s*children:\s*RETURNING_WORLD_ENTRY_SCRIPT\s*\},/u);
  assert.match(world, /useEffect\(\(\) => rememberWorldEntry\(\), \[\]\)/u);
});
