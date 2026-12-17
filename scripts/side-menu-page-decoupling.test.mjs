import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import test from "node:test";
import postcss from "postcss";
import { menuGated, selectorList, subjectCompound } from "./helpers/menu-gate.mjs";

/* Owner (2026-12-17, O5): 「html[data-side-menu-open] から ~477 のページセレクタを
   切り離す」. Opening or closing the side menu sets html[data-side-menu-open];
   a page rule keyed on that root flag made the browser restyle every element
   it could select, on every open and close. Page rules now stand down with
   the branch the menu makes inert (`:not([inert], [inert] *)` or
   `:is([inert], [inert] *)` on the element they style: same specificity, same
   elements). The root flag stays where its subject is the root itself (html,
   body, the page's main, which are on the menu's own path and never inert),
   and those rules may not set an inherited or custom property, which would
   restyle the whole page under them through inheritance. The scroll lock
   (styles-world/25.css) keeps html[data-side-menu-open="true"]. */

const root = new URL("../", import.meta.url);
const files = [];
const walk = (dir) => {
  for (const entry of readdirSync(new URL(dir, root))) {
    const path = `${dir}${entry}`;
    if (statSync(new URL(path, root)).isDirectory()) walk(`${path}/`);
    else if (path.endsWith(".css")) files.push(path);
  }
};
walk("src/");

const ROOT_SUBJECT =
  /^(?:html|body|main|:root)\b|^\.(?:site-shell|rxs-page|manager-page|dream-page|tb-page|search-page|gallery-page|exhibition-page)(?![\w-])/;
// Properties that do not inherit and are safe on the page root under the flag.
const ROOT_SAFE = /^(?:overflow(?:-[xy])?|height|min-height|touch-action|timeline-scope|scrollbar-gutter|overscroll-behavior(?:-[xy])?)$/;

const flagged = [];
for (const file of files) {
  const css = readFileSync(new URL(file, root), "utf8");
  if (!css.includes("data-side-menu-open")) continue;
  postcss.parse(css).walkRules((rule) => {
    if (!rule.selector.includes("data-side-menu-open")) return;
    for (const part of selectorList(rule.selector))
      if (part.includes("data-side-menu-open")) flagged.push({ file, part, rule });
  });
}

test("the root flag selects only the root: html, body or the page's main", () => {
  assert.ok(flagged.length > 0);
  for (const { file, part } of flagged) {
    const subject = subjectCompound(part).replace(/::[\w-]+$/, "");
    assert.match(subject, ROOT_SUBJECT, `${file}: ${part}`);
  }
});

test("a rule on the root flag sets no inherited or custom property", () => {
  for (const { file, part, rule } of flagged) {
    rule.walkDecls((decl) => {
      assert.match(decl.prop, ROOT_SAFE, `${file}: ${part} { ${decl.prop} }`);
    });
  }
});

test("the scroll lock keeps the flag on html and body", () => {
  const lock = readFileSync(new URL("src/styles-world/25.css", root), "utf8");
  assert.match(
    lock,
    /html\[data-side-menu-open="true"\],\s*html\[data-side-menu-open="true"\] body \{\s*overflow: hidden !important;/,
  );
});

test("page rules stand down with the menu's inert branch, in both forms", () => {
  let gated = 0;
  let stepBack = 0;
  for (const file of files) {
    const css = readFileSync(new URL(file, root), "utf8");
    if (!css.includes("[inert] *")) continue;
    postcss.parse(css).walkRules((rule) => {
      for (const part of selectorList(rule.selector)) {
        if (part.includes(":not([inert], [inert] *)")) {
          // Only on the subject, so the gate drops exactly the styled element.
          assert.ok(menuGated(part), `${file}: ${part}`);
          gated += 1;
        } else if (part.includes(":is([inert], [inert] *)")) stepBack += 1;
      }
    });
  }
  // About 470 selectors moved off the root flag (owner 2026-12-17, O5).
  assert.ok(gated >= 400, String(gated));
  assert.ok(stepBack >= 8, String(stepBack));
});
