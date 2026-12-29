import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import { join, relative } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";
import { linkComponentSheet } from "../src/lib/component-sheet.ts";

const root = fileURLToPath(new URL("../", import.meta.url));
const read = (path) => readFileSync(join(root, path), "utf8");

test("a component's own sheet is in the server's head, after the route's, once", () => {
  const Term = () => {
    linkComponentSheet("/assets/term.css");
    return h("a", null, "term");
  };
  const html = renderToString(
    h(
      "html",
      null,
      h("head", null, h("link", { rel: "stylesheet", href: "/assets/route.css", precedence: "default" })),
      h("body", null, h(Term), h(Term)),
    ),
  );
  const sheets = [...html.matchAll(/<link rel="stylesheet" href="([^"]+)" data-precedence="([^"]+)"/g)];
  assert.deepEqual(
    sheets.map(([, href, precedence]) => [href, precedence]),
    [
      ["/assets/route.css", "default"],
      ["/assets/term.css", "component"],
    ],
  );
  assert.ok(html.indexOf("term.css") < html.indexOf("</head>"));
  // Nothing of it in the component's own markup, so hydration has no extra node.
  assert.ok(html.endsWith("<body><a>term</a><a>term</a></body></html>"), html);
});

// A <link precedence> holds back whatever renders it. Under the router's outlet that is the whole page:
// the old one is hidden behind an empty fallback for at least 300 ms. Only a component with a boundary of
// its own, one outside the outlet, or one whose page opens under a cover may use it.
// Keep inline styles with a precedence in this inventory as well.
test("no page waits bare for a component's sheet", () => {
  const files = readdirSync(join(root, "src"), { recursive: true, withFileTypes: true })
    .filter((entry) => entry.isFile() && /\.(?:tsx|jsx)$/.test(entry.name))
    .map((entry) => relative(root, join(entry.parentPath, entry.name)))
    .filter((path) => /<(?:link|style)\b[^>]*\bprecedence=/.test(read(path)))
    .sort();
  assert.deepEqual(files, [
    "src/components/command-deck/home-side-menu.tsx",
    "src/components/discussion/site-discussion.tsx",
    "src/components/final-stage/royal-exhibit.tsx",
    "src/components/library/record-return-navigation.tsx",
    "src/components/library/recovery-tiles.tsx",
    "src/components/library/scene-return-navigation.tsx",
    "src/components/phone-landscape-menu.tsx",
    "src/components/portal/word-portal-host.tsx",
    "src/components/search/quick-search-dialog.tsx",
    "src/lib/error-component.tsx",
  ]);
  assert.match(read("src/components/world/external-cinema-link.tsx"), /linkComponentSheet\(cinemaExitCss\);/);
  assert.match(read("src/components/portal/word-portal-text.tsx"), /linkComponentSheet\(wordPortalCssUrl\);/);
});
