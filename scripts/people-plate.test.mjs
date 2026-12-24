import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

import postcss from "postcss";

const sheet = postcss.parse(
  readFileSync(new URL("../src/styles-people-plate.css", import.meta.url), "utf8"),
);
const all = (selector) => {
  const rules = [];
  sheet.walkRules((rule) => {
    if (rule.selector.replace(/\s+/g, " ").trim() === selector) rules.push(rule);
  });
  return rules;
};
const one = (selector) => {
  const [rule, ...more] = all(selector);
  assert.ok(rule && more.length === 0, selector);
  return rule;
};
const values = (rule) =>
  Object.fromEntries(
    rule.nodes
      .filter((node) => node.type === "decl")
      .map((node) => [node.prop, node.value.replace(/\s+/g, " ")]),
  );

/* Lit from the first frame, ゼウス' white and ローア's red stage went bright and then
   darker under the arriving picture: two flashes in a second, one of them red
   (scripts/verify-route-transitions.mjs, 2026-12-24). */
test("a person's stage is ink on arrival and its light opens from behind the picture", () => {
  const cloth = one(
    'html:not([data-world-effects="economy"]):not([data-loading]) &:has(> .dossier-orbit[data-part]) #dossier-profile .manager-portrait-column::after',
  );
  assert.equal(cloth.parent.params, "(prefers-reduced-motion: no-preference)");
  const style = values(cloth);
  // At rest it is not there, it takes no press and never lies on the picture.
  assert.equal(style.opacity, "0");
  assert.equal(style["pointer-events"], "none");
  assert.equal(style["z-index"], "0");
  assert.equal(style.inset, "0");
  assert.match(style.background, /^var\(--pk-ink,/);
  // Before its turn it covers the whole stage: later than the picture's own start.
  const [, delay] = style.animation.match(
    /^pl-light \d+ms cubic-bezier\([^)]+\) calc\(var\(--dm-arrive-delay, var\(--sv-arrive\)\) \+ (\d+)ms\) backwards$/,
  );
  assert.ok(Number(delay) >= 300, delay);

  let frames;
  sheet.walkAtRules("keyframes", (rule) => {
    if (rule.params === "pl-light") frames = rule;
  });
  const points = Object.fromEntries(
    frames.nodes.map((step) => {
      const { opacity, "clip-path": path } = values(step);
      assert.equal(opacity, "1", step.selector);
      const [rule, ...corners] = path.match(/^polygon\( ?(.*?) ?\)$/)[1].split(/, ?/);
      assert.equal(rule, "evenodd");
      return [step.selector, corners];
    }),
  );
  const stage = ["0 0", "100% 0", "100% 100%", "0 100%", "0 0"];
  assert.deepEqual(points.from, [...stage, ...stage.map(() => "50% 50%")]);
  assert.deepEqual(points.to, [...stage, ...stage]);
});

/* The property `scale` multiplies the radius inside the button's transform: under a
   finger it ran up to 30px towards the centre, and the release fell on the stage. */
test("a pressed button of the ring stays under the finger", () => {
  const press = one(
    '.dossier-orbit-ring > button:not([aria-selected="true"]):is(:active, [data-press])',
  );
  assert.deepEqual(values(press), { scale: "none" });
});

/* An older sheet stacks the index on wide windows (flex-direction: column); its two
   links then hung over the picture at the end of a file. */
test("the way back and the map stand side by side above the list", () => {
  const boxes = all("> .manager-pagination-index.manager-pagination-index").map(values);
  assert.deepEqual(
    boxes.filter(({ display }) => display).map(({ display, "flex-flow": flow }) => [display, flow]),
    [["flex", "row wrap"]],
  );
});

test("one person's sentence among the facts has a row of its own", () => {
  for (const file of ["rider-page.tsx", "manager-stub.tsx"])
    assert.match(
      readFileSync(new URL(`../src/components/world/${file}`, import.meta.url), "utf8"),
      /<div key=\{f\.dt\} data-wide=\{f\.dd\.length > 20 \|\| undefined\}>/,
      file,
    );
  assert.equal(values(one("> [data-wide]"))["grid-column"], "1 / -1");
});
