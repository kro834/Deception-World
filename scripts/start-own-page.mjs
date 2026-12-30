// A page left before it had started ends its start late: its imports are
// cancelled, and TanStack Start's `.finally(() => window.$_TSR?.h())` runs when
// the next page already stands in the window. In Safari's engine `window` then
// names that next page. h() deletes the page's start data once it has streamed,
// so the page the reader went Back to found none and stayed empty (2026-12-30:
// 7 to 9 of some 100 quick Backs to /library and /search in WebKit).
// The start now remembers its own page's data and ends only that.
const FILE = /\/@tanstack\/react-start-client\/dist\/esm\/hydrateStart\.js$/;
const SHARED = "return hydrateStart().finally(() => window.$_TSR?.h());";
const OWN =
  "const own = window.$_TSR; return hydrateStart().finally(() => { if (own && window.$_TSR === own) own.h(); });";

export function keepStartToOwnPage(code) {
  if (code.split(SHARED).length !== 2)
    throw new Error(
      "start-own-page: @tanstack/react-start-client ends its start in another way now. Check whether a page left early still ends the next page's start (scripts/start-own-page.mjs).",
    );
  return code.replace(SHARED, () => OWN);
}

export function startOwnPagePlugin() {
  let server = false;
  let found = false;
  return {
    name: "deception-world:start-own-page",
    enforce: "pre",
    configResolved(config) {
      server = config.command === "serve";
    },
    transform(code, id) {
      if (!FILE.test(id.split("?")[0].replaceAll("\\", "/"))) return null;
      found = true;
      return { code: keepStartToOwnPage(code), map: null };
    },
    generateBundle() {
      // Vite builds the client first; a file moved by an update must not pass.
      if (!server && this.environment?.name === "client" && !found)
        this.error("start-own-page: the start's file was not part of the client build.");
    },
  };
}
