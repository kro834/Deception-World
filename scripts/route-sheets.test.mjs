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
    querySelectorAll: () => present.map((link) => typeof link === "string"
      ? { rel: "stylesheet", href: link }
      : link),
    createElement: () => ({}),
    head: { addEventListener() {}, append: (link) => added.push(link) },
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

test("Rexonance navigation requests its declared fonts under the cover once", () => {
  const font = {
    rel: "preload",
    as: "font",
    type: "font/woff2",
    href: "/forge.woff2",
    crossOrigin: "anonymous",
  };
  const outline = { ...font, href: "/outline.woff2" };
  const head = () => ({ links: [font, outline, font] });
  const document = page({ ...outline, href: "https://site.test/outline.woff2" });

  preloadRouteSheets(router({ "/rexonance-saga": head }), "/rexonance-saga", document);
  assert.deepEqual(document.added, [{ ...font, href: "https://site.test/forge.woff2" }]);

  const other = page();
  preloadRouteSheets(router({ "/elsewhere": head }), "/elsewhere", other);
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

test("route stylesheet failure retries once at the original position, preserves media and retires with its source", () => {
  const links = [];
  let listener;
  let observed;
  let disconnected = false;
  const head = {
    ownerDocument: {
      location: { origin: "https://site.test" },
      defaultView: {
        MutationObserver: class {
          constructor(callback) { observed = callback; }
          observe() {}
          disconnect() { disconnected = true; }
        },
      },
    },
    querySelectorAll(selector) {
      return links.filter((link) =>
        (selector.includes('rel="stylesheet"') && link.rel === "stylesheet") ||
        (selector.includes('as="style"') && link.rel === "preload" && link.as === "style"),
      );
    },
    addEventListener(name, callback, capture) {
      assert.equal(name, "error");
      assert.equal(capture, true);
      listener = callback;
    },
    append(link) { link.parentElement = head; links.push(link); },
  };
  const page = {
    baseURI: "https://site.test/world",
    querySelectorAll: () => links,
    createElement: () => ({}),
    head,
  };
  const routerFor = (href) => router({ "/search": () => ({ links: [{ rel: "stylesheet", href }] }) });
  const stylesheet = (href) => {
    const sheet = {
      rel: "stylesheet",
      href,
      media: "(min-width: 400px)",
      parentElement: head,
      cloneNode() {
        const copy = {
          ...this,
          remove() { links.splice(links.indexOf(this), 1); this.parentElement = null; },
        };
        return copy;
      },
      after(copy) { links.splice(links.indexOf(this) + 1, 0, copy); },
    };
    head.append(sheet);
    return sheet;
  };
  const error = (target) => listener({ target, currentTarget: head });
  preloadRouteSheets(routerFor("/assets/styles-search-12345678.css"), "/search", page);
  const sheet = stylesheet("https://site.test/assets/styles-search-12345678.css");
  error(sheet);
  const copy = links.at(-1);
  assert.equal(copy.href, sheet.href + "?retry=1");
  assert.equal(copy.media, sheet.media);
  assert.equal(links[links.indexOf(sheet) + 1], copy);
  error(sheet);
  error(copy);
  assert.equal(links.length, 3);
  links.splice(links.indexOf(sheet), 1);
  sheet.parentElement = null;
  observed();
  assert.equal(links.includes(copy), false);
  assert.equal(disconnected, true);

  preloadRouteSheets(routerFor("/assets/styles-other-12345678.css"), "/search", page);
  const other = stylesheet("https://site.test/assets/styles-other-12345678.css");
  stylesheet(other.href + "?retry=1");
  const prior = links.length;
  error(other);
  assert.equal(links.length, prior, "an existing recovery link prevents a duplicate retry");

  preloadRouteSheets(routerFor("https://other.test/style.css"), "/search", page);
  const external = stylesheet("https://other.test/style.css");
  const afterExternal = links.length;
  error(external);
  assert.equal(links.length, afterExternal, "never retry an external stylesheet");
});
