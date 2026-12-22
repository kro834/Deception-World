import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { preloadRouteSheets } from "../src/lib/route-sheets.ts";

function router(heads) {
  return {
    buildLocation: ({ to }) => ({ pathname: to }),
    matchRoutes: ({ pathname }) =>
      Object.keys(heads).map((routeId) => ({ routeId, params: { id: pathname.split("/").pop() } })),
    routesById: Object.fromEntries(
      Object.entries(heads).map(([routeId, head]) => [routeId, { options: { head } }]),
    ),
  };
}

function page(...present) {
  const added = [];
  return {
    added,
    baseURI: "https://site.test/world",
    querySelectorAll: () => present.map((href) => ({ href })),
    createElement: () => ({}),
    head: { append: (link) => added.push(link) },
  };
}

test("a destination's own sheets are asked for from its head, before its code is here", () => {
  const document = page("https://site.test/here.css");
  preloadRouteSheets(
    router({
      __root__: ({ matches }) => ({
        links: [
          { rel: "stylesheet", href: `/site-${matches.length}.css` },
          { rel: "stylesheet", href: "/here.css" },
          { rel: "icon", href: "/favicon.png" },
        ],
      }),
      "/riders/$id": ({ params }) => ({
        links: [
          { rel: "stylesheet", href: `/${params.id}.css` },
          { rel: "stylesheet", href: `/${params.id}.css` },
          { rel: "preload", as: "image", href: "/hero.webp" },
        ],
      }),
      "/plain": undefined,
    }),
    "/riders/saga",
    document,
  );
  assert.deepEqual(document.added, [
    { rel: "preload", as: "style", href: "https://site.test/site-3.css" },
    { rel: "preload", as: "style", href: "https://site.test/saga.css" },
  ]);

  // A head that needs what only the page's loader knows: the router asks later.
  const other = page();
  preloadRouteSheets(router({ "/x": ({ loaderData }) => ({ links: [loaderData.sheet] }) }), "/x", other);
  assert.deepEqual(other.added, []);
});

// Why the address is written in full. If React ever stops treating a preload
// it finds as a sheet that has arrived, the note in route-sheets.ts is stale.
test("React does not wait for a sheet it finds preloaded under its own href", () => {
  const react = readFileSync(
    createRequire(import.meta.url).resolve("react-dom/client").replace(/client\.js$/, "cjs/react-dom-client.development.js"),
    "utf8",
  );
  assert.match(
    react,
    /querySelector\(\s*'link\[rel="preload"\]\[as="style"\]\['? ?\+ key \+ "\]"\s*\)\s*\? \(state\.loading = Loaded\)/,
  );
});
