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
  const environment = {
    exports,
    require(name) {
      if (name === "react")
        return { lazy: (factory) => factory, Suspense: ({ children }) => children };
      if (name === "@tanstack/react-router") return { createFileRoute: () => (config) => config };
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
    "../styles-site-display-fonts.css?url",
    "../styles-font-subsets-display.css?url",
    "../styles-artwork-stage.css?url",
    "../styles-command-deck.css?url",
    "../styles-ring-home.css?url",
    "../styles-command-deck-works.css?url",
    "../styles-home-directory.css?url",
  ];
  // Owner (2026-12-06): opening "/" always displays the CommandDeck dashboard first.
  assert.deepEqual(
    Array.from(head({}).links.filter((link) => link.rel === "stylesheet"), (link) => link.href),
    expectedDashboardLinks,
  );
  const preload = head({}).links.filter((link) => link.rel === "preload");
  assert.equal(preload.length, 1, "only the lead print is preloaded for the dashboard");
  assert.equal(preload[0].imageSrcSet, poster.COMMAND_DECK_LEAD_POSTER.srcSet);
  assert.equal(preload[0].imageSizes, poster.commandDeckArtworkSizes(1024, 1536));
  assert.equal(preload[0].href, undefined, "legacy browsers must not also fetch a different candidate");
  environment.document = {};
  assert.equal(head({}).links.some((link) => link.rel === "preload"), false, "no speculative preload on in-app return");
  delete environment.document;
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
  assert.ok(
    expectedDashboardLinks.indexOf("../styles-site-display-fonts.css?url") <
      expectedDashboardLinks.indexOf("../styles-font-subsets-display.css?url"),
  );
  assert.equal(head({ "opening-audit": "" }).links.at(-1).href, opening.at(-1).href);
});
