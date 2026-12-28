import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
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
  const root = fileURLToPath(new URL("../src/routes/api/", import.meta.url));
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
  const login = read("src/components/account/login-page.tsx");
  assert.match(login, /if \(event\.persisted\) setPending\(false\)/);
  assert.match(login, /addEventListener\("pageshow", onPageShow\)/);
  assert.match(read("src/routes/__root.tsx"), /name: "robots", content: "noindex"/);
  assert.match(read("src/routes/index.tsx"), /lazy\(\(\) => loadDashboard\(\)/);
  assert.match(
    read("src/components/command-deck/command-deck-loader.ts"),
    /const importDashboard = \(\) => import\("\.\/command-deck"\)/,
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

test("an unknown /api/ address answers a small JSON 404, not the page", async () => {
  const { default: middleware } = await import("../server/middleware/api-not-found.ts");
  const page = () =>
    new Response("<!DOCTYPE html><html></html>", {
      status: 404,
      headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public" },
    });
  for (const method of ["GET", "POST", "DELETE"]) {
    const event = { url: new URL("https://site.test/api/nope"), req: { method, headers: new Headers() } };
    const missing = await middleware(event, page);
    assert.equal(missing.status, 404);
    assert.equal(missing.headers.get("cache-control"), "no-store");
    assert.match(missing.headers.get("content-type"), /^application\/json/);
    assert.deepEqual(await missing.json(), { error: "not_found" });
  }
  const head = { url: new URL("https://site.test/api/nope"), req: { method: "HEAD", headers: new Headers() } };
  assert.equal(await (await middleware(head, page)).text(), "");
  // A page's 404 and an API route's own 404 stay as they are.
  const pageEvent = { url: new URL("https://site.test/nope"), req: { method: "GET", headers: new Headers() } };
  const pageMissing = page();
  assert.equal(await middleware(pageEvent, () => pageMissing), pageMissing);
  const own = Response.json({ error: "作品が見つかりませんでした。" }, { status: 404 });
  const apiEvent = { url: new URL("https://site.test/api/gallery/x"), req: { method: "DELETE", headers: new Headers() } };
  assert.equal(await middleware(apiEvent, () => own), own);
});

test("a discussion comment of only invisible characters is empty on both sides", async () => {
  const { isBlankDiscussionText } = await import("../src/lib/discussion/contract.ts");
  for (const blank of ["", "  ", "​", "‌‍", "⁠﻿", " ​\n­ "])
    assert.equal(isBlankDiscussionText(blank), true, JSON.stringify(blank));
  for (const text of ["a", "​あ", "👍", "👨‍👩"])
    assert.equal(isBlankDiscussionText(text), false, text);
  assert.match(read("src/lib/discussion/service.server.ts"), /isBlankDiscussionText\(result\)/);
  assert.match(read("src/components/discussion/discussion.tsx"), /if \(isBlankDiscussionText\(draft\) \|\| operation\.current\) return;/);
});

test("the root's always-on parts step aside alone when they throw", () => {
  const root = read("src/routes/__root.tsx");
  assert.match(root, /const AppGuards = droppable\(RouteAppGuards\);/);
  for (const part of [
    "DialogOpenFlag",
    "PressFeedback",
    "DynamicGui",
    "FxMotion",
    "RingMotion",
    "PhraseFit",
    "ReleaseRemovedPages",
    "ReleaseLeavingPage",
    "PerfHudGate",
    "GalleryStickerWarmup",
  ])
    assert.match(root, new RegExp(`const ${part} = droppable\\(function ${part}\\(\\)`), part);
  assert.match(root, /<OptionalPartBoundary>\s*<Part \/>\s*<\/OptionalPartBoundary>/);
});

test("a backdrop respects movement, cancellation and a second finger, then accepts a fresh tap", () => {
  const dialog = new EventTarget();
  const tap = { currentTarget: dialog, target: dialog, pointerId: 2, clientX: 25, clientY: 60 };
  const send = (type, fields) => dialog.dispatchEvent(Object.assign(new Event(type), {
    pointerId: 2, clientX: 25, clientY: 60, ...fields,
  }));
  for (const [type, fields] of [
    ["pointermove", { clientX: 44 }],
    ["pointercancel", {}],
    ["pointerdown", { pointerId: 3 }],
    ["contextmenu", {}],
  ]) {
    noteBackdropPress(tap);
    send(type, fields);
    send("pointerup");
    assert.equal(pressBeganOnBackdrop(tap), false, type);
  }
  for (const fields of [{ button: 2 }, { isPrimary: false }]) {
    noteBackdropPress({ ...tap, ...fields });
    assert.equal(pressBeganOnBackdrop(tap), false);
  }
  noteBackdropPress(tap);
  assert.equal(pressBeganOnBackdrop({ ...tap, type: "pointerup", pointerId: 3 }), false);
  noteBackdropPress(tap, false);
  assert.equal(pressBeganOnBackdrop(tap), false);
  noteBackdropPress(tap);
  send("pointerup", { clientX: 29 });
  assert.equal(pressBeganOnBackdrop({ ...tap, pointerId: undefined, clientX: 29 }), true);
  assert.equal(pressBeganOnBackdrop(tap), false);
});
