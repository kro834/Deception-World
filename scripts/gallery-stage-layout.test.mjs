import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import ts from "typescript";

const page = readFileSync(
  new URL("../src/components/gallery/gallery-page.tsx", import.meta.url),
  "utf8",
);
const css = readFileSync(
  new URL("../src/styles-gallery-wall.css", import.meta.url),
  "utf8",
);
const file = ts.createSourceFile(
  "gallery.tsx",
  page,
  ts.ScriptTarget.Latest,
  true,
  ts.ScriptKind.TSX,
);
const elements = [];
const visit = (node) => {
  if (ts.isJsxElement(node)) elements.push(node);
  ts.forEachChild(node, visit);
};
visit(file);
const attrs = (node) => node.openingElement.attributes.getText(file);

test("title and save feedback reserve separate scrollable slots even when their text is absent", () => {
  const caption = elements.find(
    (node) =>
      node.openingElement.tagName.getText(file) === "figcaption" &&
      /表示中の作品番号とタイトル/.test(attrs(node)),
  );
  const feedback = elements.find((node) => /className="gallery-stage-feedback"/.test(attrs(node)));
  assert.ok(caption);
  assert.ok(feedback);
  assert.ok(
    ts.isJsxElement(feedback.parent),
    "feedback wrapper is unconditional JSX, not a conditional branch",
  );
  for (const slot of [caption, feedback]) assert.match(attrs(slot), /tabIndex=\{0\}/);
  assert.match(
    caption.getText(file),
    /<span>\{titles\[featured.id\]\}<\/span>/,
    "the complete title stays available",
  );
  assert.match(feedback.getText(file), /featureMessage &&/);
  assert.match(feedback.getText(file), /featureError &&/);
  assert.match(feedback.getText(file), /role="status"/);
  assert.match(feedback.getText(file), /role="alert"/);
  // 2026-12-17: the caption shares the rail under the print and the feedback
  // one line under the actions. Both keep a fixed height whatever they hold,
  // so a late title or a saved choice never moves the wall below.
  const flat = css.replace(/\s+/g, " ");
  for (const [selector, height] of [
    ["& .gallery-feature > figcaption", "var(--stage-rail)"],
    ["& .gallery-stage-feedback", "48px"],
  ]) {
    const rule = flat.match(
      new RegExp(selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + " \\{([^}]+)\\}"),
    )?.[1];
    assert.ok(rule, selector);
    for (const prop of ["height", "min-height", "max-height"])
      assert.ok(rule.includes(` ${prop}: ${height};`), `${selector} ${prop}`);
    assert.match(rule, /box-sizing: border-box/);
    assert.match(rule, /overflow: auto/);
  }
  // From an auto width WebKit narrows a ratio window once its height is limited.
  assert.match(
    flat,
    /& \.artwork-stage \.artwork-stage__aperture \{[^}]* width: 100%;[^}]*max-height: var\(--stage-window\);[^}]*aspect-ratio: var\(--gallery-feature-ratio/,
  );
  const rails = [...flat.matchAll(/--stage-rail: ([^;]+);/g)].map((match) => match[1]);
  assert.ok(rails.length >= 3);
  for (const rail of rails) assert.match(rail, /^(?:4[4-9]|[5-9]\d)px$/, "a fixed rail, tall enough to touch");
  assert.doesNotMatch(
    css,
    /artwork-stage__information\s*\{[^}]*height:/,
    "whole information column does not add a nested scroll viewport",
  );
});
