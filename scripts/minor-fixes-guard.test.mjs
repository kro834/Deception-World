import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import test from "node:test";
import { noteBackdropPress, pressBeganOnBackdrop } from "../src/lib/backdrop-press.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("a dialog closes only for a press that began on its backdrop", () => {
  const dialog = {};
  const panel = {};
  // Press and release on the backdrop: closes, once.
  noteBackdropPress({ target: dialog, currentTarget: dialog });
  assert.equal(pressBeganOnBackdrop({ target: dialog, currentTarget: dialog }), true);
  assert.equal(pressBeganOnBackdrop({ target: dialog, currentTarget: dialog }), false);
  // A selection dragged out of the panel onto the backdrop: stays open.
  noteBackdropPress({ target: panel, currentTarget: dialog });
  assert.equal(pressBeganOnBackdrop({ target: dialog, currentTarget: dialog }), false);
  // A click with no press at all (synthesized): stays open.
  assert.equal(pressBeganOnBackdrop({ target: dialog, currentTarget: dialog }), false);
});

test("every backdrop-dismissed dialog uses the press gate", () => {
  for (const [file, count] of [
    ["src/components/world/world-home.tsx", 2],
    ["src/components/world/world-chrome.tsx", 1],
    ["src/components/world/manager-stub.tsx", 1],
    ["src/components/world/rider-page.tsx", 1],
    ["src/components/final-stage/final-stage.tsx", 1],
    ["src/components/saga-cinema/saga-cinema.tsx", 1],
    ["src/components/dream-chapter/dream-chapter.tsx", 2],
  ]) {
    const source = read(file);
    assert.equal(source.match(/onPointerDown=\{noteBackdropPress\}/g)?.length ?? 0, count, file);
    assert.ok((source.match(/pressBeganOnBackdrop\(/g)?.length ?? 0) >= count, file);
  }
});

test("API routes answer unsupported methods with 405 naming their real methods", () => {
  const root = new URL("../src/routes/api/", import.meta.url).pathname;
  const files = [];
  const walk = (dir) => {
    for (const name of readdirSync(dir)) {
      const path = join(dir, name);
      if (statSync(path).isDirectory()) walk(path);
      else if (/\.tsx?$/.test(name)) files.push(path);
    }
  };
  walk(root);
  assert.ok(files.length >= 10);
  for (const path of files) {
    const source = readFileSync(path, "utf8");
    const any = source.match(/ANY: \(\) => methodNotAllowed\("([^"]+)"\)/);
    assert.ok(any, `${path} declares ANY`);
    const methods = [...source.matchAll(/^\s+(GET|POST|PATCH|PUT|DELETE): (?:async )?\(/gm)].map(
      (m) => m[1],
    );
    const real = methods.filter(
      (method) => !new RegExp(`${method}: \\(\\) => methodNotAllowed`).test(source),
    );
    assert.deepEqual(any[1].split(", ").sort(), [...new Set(real)].sort(), path);
  }
});

test("small regressions stay fixed", () => {
  const login = read("src/routes/login.tsx");
  assert.match(login, /if \(event\.persisted\) setPending\(false\)/);
  assert.match(login, /addEventListener\("pageshow", onPageShow\)/);
  assert.match(read("src/routes/__root.tsx"), /name: "robots", content: "noindex"/);
  assert.match(
    read("src/routes/index.tsx"),
    /lazy\(\(\) =>\s*importWithRetry\(\(\) => import\("@\/components\/command-deck\/command-deck"\)\)/,
  );
  assert.match(read("src/components/library/library-hub.tsx"), /toLocaleDateString\("sv-SE"\)/);
  assert.match(
    read("vite.config.ts"),
    /"\/gallery": \{\s*headers: \{ "cache-control": "private, no-cache" \}/,
  );
  assert.match(read("server/middleware/grok-pwa.ts"), /method === "HEAD" && isManifest/);
  assert.match(read("src/routes/api/auth/$.ts"), /request\.method === "HEAD"/);
  assert.equal(read("src/lib/db.ts").match(/pool\.on\("error"/g)?.length, 2);
});

test("a rider file remounts per rider and its tab keys leave modified arrows alone", () => {
  assert.match(read("src/routes/riders/$id.tsx"), /<RiderPage key=\{id\} id=\{id\} \/>/);
  const modified = /altKey \|\| [a-z]+\.ctrlKey \|\| [a-z]+\.metaKey \|\| [a-z]+\.shiftKey\) *\n? *return/;
  assert.match(read("src/components/world/dossier-orbit.tsx"), modified);
  assert.match(read("src/lib/liquid/boot.js"), modified);
});

test("a 404 from the function names its own revalidating Cache-Control", async () => {
  // The CDN's path rules (/assets/** immutable, /gallery/** a week) also
  // match a missing file's path; only the function's own header overrides.
  const { default: middleware } = await import("../server/middleware/missing-response-cache.ts");
  const event = { url: new URL("https://site.test/assets/gone.js"), req: { method: "GET", headers: new Headers() } };
  const missing = await middleware(event, () => new Response("gone", { status: 404 }));
  assert.equal(missing.status, 404);
  assert.equal(missing.headers.get("cache-control"), "public, max-age=0, must-revalidate");
  assert.equal(await missing.text(), "gone");
  const own = new Response(null, { status: 404, headers: { "cache-control": "no-store" } });
  assert.equal(await middleware(event, () => own), own);
  const found = new Response("ok");
  assert.equal(await middleware(event, () => found), found);
});
