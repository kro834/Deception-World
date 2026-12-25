import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import * as poster from "../src/lib/command-deck-poster.ts";
import * as mode from "../src/lib/command-deck-mode.ts";

test("the initial visit always stays on the dashboard unless replay is explicitly requested", () => {
  assert.equal(mode.isDocumentEntryOpening(), false);
  for (const opening of [undefined, false, 0, "0", "false", "true", {}, [], [1]]) {
    assert.equal(mode.showsOpening(mode.validateCommandDeckSearch({ opening })), false);
  }
  for (const opening of [true, 1, "1"]) {
    assert.deepEqual(mode.validateCommandDeckSearch({ opening }), { opening: true });
    assert.equal(mode.showsOpening(mode.validateCommandDeckSearch({ opening })), true);
  }
});

test("existing audit links retain the opening, without coercing unrelated query values", () => {
  for (const value of ["", true, 1, "1"]) {
    assert.equal(
      mode.showsOpening(mode.validateCommandDeckSearch({ "opening-audit": value })),
      true,
    );
  }
  for (const value of [undefined, false, "false", 0]) {
    assert.equal(
      mode.showsOpening(mode.validateCommandDeckSearch({ "opening-audit": value })),
      false,
    );
  }
});

test("dashboard head is always served on /; replay head retains its exact cinema assets", () => {
  const source = readFileSync(new URL("../src/routes/index.tsx", import.meta.url), "utf8");
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX },
  }).outputText;
  const exports = {};
  let dashboardRequests = 0;
  const environment = {
    exports,
    require(name) {
      if (name === "react")
        return { lazy: (factory) => factory, Suspense: ({ children }) => children };
      if (name === "@tanstack/react-router") return { createFileRoute: () => (config) => config };
      if (name === "@/components/command-deck/command-deck-loader")
        return { loadDashboard: async () => { dashboardRequests++; } };
      if (name === "@/components/command-deck/command-deck-ssr")
        return { serverDashboard: { posterScript: "select-world-print" } };
      if (name === "@/lib/command-deck-mode") return mode;
      if (name === "@/lib/command-deck-poster") return poster;
      if (name === "@/lib/opening-logo")
        return {
          OPENING_LOGO_FIRST: { src: "/logo.webp", srcSet: "logo-set" },
          OPENING_LOGO_SIZES: "logo-size",
        };
      if (name === "@/lib/world-head") return { DOSSIER_HUD_FONTS_URL: "hud-fonts" };
      if (name.endsWith("?url")) return { default: name };
      return {};
    },
  };
  runInNewContext(code, environment);
  const head = (search) =>
    exports.Route.head({ match: { search: mode.validateCommandDeckSearch(search) } });
  const expectedDashboardLinks = [
    "../styles-name-words.css?url",
    "../styles-font-subsets-display.css?url",
    "../styles-artwork-stage.css?url",
    "../styles-command-deck-route.css?url",
  ];
  const dashboard = readFileSync(new URL("../src/styles-command-deck-route.css", import.meta.url), "utf8");
  assert.deepEqual([...dashboard.matchAll(/@import "\.\/(.*?)";/g)].map((m) => "../" + m[1] + "?url"), [
    "../styles-command-deck.css?url",
    "../styles-ring-home.css?url",
    "../styles-command-deck-works.css?url",
    "../styles-home-directory.css?url",
  ], "preserve the complete dashboard cascade in one request");
  // Owner (2026-12-06): opening "/" always displays the CommandDeck dashboard first.
  assert.deepEqual(
    Array.from(head({}).links.filter((link) => link.rel === "stylesheet"), (link) => link.href),
    expectedDashboardLinks,
  );
  const preload = head({}).links.filter((link) => link.rel === "preload");
  assert.equal(preload.length, 0, "the cacheable HTML must not preload the wrong print");
  assert.deepEqual(Array.from(head({}).scripts, (item) => item.children),
    [mode.RETURNING_WORLD_ENTRY_SCRIPT, "select-world-print"]);
  assert.equal(head({ opening: 1 }).scripts, undefined);
  exports.Route.beforeLoad({ search: {} });
  assert.equal(dashboardRequests, 0, "the server renders the selected view directly");
  environment.document = {};
  exports.Route.beforeLoad({ search: { opening: true } });
  assert.equal(dashboardRequests, 0, "the opening does not warm the dashboard");
  exports.Route.beforeLoad({ search: {}, preload: true });
  assert.equal(dashboardRequests, 0, "hovering a home link does not load the dashboard");
  exports.Route.beforeLoad({ search: {} });
  assert.equal(dashboardRequests, 1, "the dashboard starts loading before the view mounts");
  assert.equal(head({}).links.some((link) => link.rel === "preload"), false, "no speculative preload on in-app return");
  delete environment.document;
  assert.equal(head({ view: "works" }).links.some((link) => link.rel === "preload"), false,
    "explicit works URLs can restore a different poster");
  assert.deepEqual(mode.validateCommandDeckSearch({ view: "unknown" }), {});
  assert.deepEqual(mode.validateCommandDeckSearch({ view: "works" }), { view: "works" });
  assert.deepEqual(
    Array.from(head({ view: "works" }).links.filter((link) => link.rel === "stylesheet"), (link) => link.href),
    expectedDashboardLinks,
  );
  assert.equal(head({ view: "works", opening: 1 }).links.at(-1).href, "../styles-opening-cinema.css?url");
  mode.endDocumentEntryOpening();
  assert.deepEqual(
    Array.from(head({}).links.filter((link) => link.rel === "stylesheet"), (link) => link.href),
    expectedDashboardLinks,
  );
  const opening = head({ opening: 1 }).links;
  assert.equal(opening.find((link) => link.rel === "preload").href, "/logo.webp");
  assert.equal(opening.at(-1).href, "../styles-opening-cinema.css?url");
  assert.equal(
    opening.some((link) =>
      [
        "../styles-name-words.css?url",
        "../styles-site-display-fonts.css?url",
        "../styles-font-subsets-display.css?url",
      ].includes(link.href),
    ),
    false,
  );
  assert.match(source, /<DeferredDisplayFonts\s*\/>/);
  assert.equal(head({ "opening-audit": "" }).links.at(-1).href, opening.at(-1).href);
});


test("dashboard route warmup joins the lazy view and a failed attempt can be retried", async () => {
  const source = readFileSync(
    new URL("../src/components/command-deck/command-deck-loader.ts", import.meta.url), "utf8",
  );
  const code = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText;
  const exports = {};
  const attempts = [];
  runInNewContext(code, {
    exports,
    require(name) {
      if (name === "@/lib/command-deck-poster") return poster;
      assert.equal(name, "@/lib/chunk-retry.js");
      return {
        importWithRetry(load) {
          assert.equal(typeof load, "function");
          return new Promise((resolve, reject) => attempts.push({ resolve, reject }));
        },
      };
    },
  });
  const prefetch = exports.loadDashboard();
  assert.equal(exports.loadDashboard(), prefetch);
  assert.equal(attempts.length, 1);
  const failed = assert.rejects(prefetch, /temporary network failure/);
  attempts[0].reject(new Error("temporary network failure"));
  await failed;

  const retry = exports.loadDashboard();
  assert.equal(exports.loadDashboard(), retry);
  assert.equal(attempts.length, 2);
  const view = { CommandDeck: () => null };
  attempts[1].resolve(view);
  assert.equal(await retry, view);
  assert.equal(await exports.loadDashboard(), view);
  assert.equal(attempts.length, 2);
});

test("World draws every poster, excluding only the previous print, even at the two ends", () => {
  const ids = Array.from({ length: 12 }, (_, i) => i);
  for (const previous of [-1, ...ids, 12, 1.5, "2", null]) {
    const expected = ids.filter((id) => id !== previous);
    const draws = expected.map((_, i) => poster.drawWorldPoster(12, previous, () => i / expected.length));
    assert.deepEqual(draws, expected);
  }
  assert.equal(poster.drawWorldPoster(1, 0), 0);
});

test("a shared document preloads and paints just the drawn print before hydration", () => {
  const lead = poster.COMMAND_DECK_LEAD_POSTER;
  const prints = [
    { ...lead, src: lead.fallbackSrc, alt: "World", sizes: poster.commandDeckArtworkSizes(lead.width, lead.height) },
    { src: "/other.webp", srcSet: "/other.webp 720w", width: 720, height: 480, sizes: "40vw", alt: "another" },
  ];
  const code = poster.buildWorldPosterScript(prints);
  for (const [previous, type, expected] of [[null,"navigate",0],[0,"reload",1],[1,"reload",0],[1,"back_forward",1]]) {
    const links = [], properties = new Map();
    const image = {
      hasAttribute: () => false,
      closest: () => ({ style: { setProperty: (key, value) => properties.set(key, value) } }),
    };
    const scope = {
      Math: { random: () => 0, floor: Math.floor }, window: {},
      sessionStorage: { getItem: () => JSON.stringify({ scene: 0, artwork: previous }) },
      performance: { getEntriesByType: () => [{ type }] },
      document: { readyState: "loading", createElement: () => ({}), head: { appendChild: (node) => links.push(node) },
        addEventListener() {}, querySelector: () => image },
      MutationObserver: class { observe() {} disconnect() {} },
    };
    runInNewContext(code, scope);
    runInNewContext(code, scope);
    assert.equal(links.length, 1);
    assert.equal(scope.window.__dwPoster, expected);
    assert.equal(links[0].href, undefined);
    assert.equal(links[0].imageSrcset, prints[expected].srcSet);
    assert.equal(links[0].imageSizes, prints[expected].sizes);
    assert.equal(properties.get("--deck-art-ratio"), (prints[expected].width / prints[expected].height).toFixed(4));
    assert.equal(image.src, prints[expected].src);
    assert.equal(image.srcset, links[0].imageSrcset);
    assert.equal(image.sizes, links[0].imageSizes);
  }
});
