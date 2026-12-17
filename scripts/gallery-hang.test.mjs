import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { GALLERY_ARTWORKS } from "../src/components/gallery/gallery-data.ts";
import {
  GALLERY_RAIL,
  GALLERY_WALLS,
  createGalleryHanger,
  galleryHangGaps,
  hangGallery,
  planGalleryWall,
} from "../src/components/gallery/gallery-hang.ts";

const css = readFileSync(new URL("../src/styles-gallery-wall.css", import.meta.url), "utf8");
const DENSITIES = ["standard", "compact", "spacious"];
// The widest measure each wall is used at (up to 540, 1020 and 1440px).
const WIDEST = { phone: 500, tablet: 900, desktop: 1320 };
const ratio = (work) => Number((work.width / work.height).toFixed(3));

const sets = {
  catalogue: GALLERY_ARTWORKS,
  newest: GALLERY_ARTWORKS.toReversed(),
  scenes: GALLERY_ARTWORKS.filter((work) => work.category === "scenes"),
  portraits: GALLERY_ARTWORKS.filter((work) => work.category === "portraits"),
  one: GALLERY_ARTWORKS.slice(0, 1),
  two: GALLERY_ARTWORKS.slice(17, 19),
  posts: [
    ...GALLERY_ARTWORKS.slice(0, 9),
    { width: 400, height: 4000 },
    { width: 6000, height: 600 },
    { width: 900, height: 900 },
    { width: 300, height: 1900 },
    { width: 1600, height: 900 },
  ],
};

function pixels(value, measure, title = 0) {
  const [, share, sign, shift] = value.match(
    /^(?:calc\()?calc\((-?[\d.]+)% ([+-]) ([\d.]+)px\)(?: \+ var\(--hang-title, 0px\)\))?$/,
  );
  return (Number(share) / 100) * measure + Number(`${sign}${shift}`) + title;
}

/** Lay the cards out as a wrapping flex row does, and return each print's box. */
function layOut(works, styles, gaps, name, measure) {
  const wall = {
    gap: Number.parseFloat(gaps[`--hang-${name}-gap`]),
    row: Number.parseFloat(gaps[`--hang-${name}-row`]),
  };
  const boxes = [];
  let line = { top: 0, x: 0, height: 0, items: 0 };
  for (const [index, style] of styles.entries()) {
    const width = pixels(style[`--hang-${name}`], measure);
    const read = (part) => (style[`--hang-${name}-${part}`] ? pixels(style[`--hang-${name}-${part}`], measure) : 0);
    const outer = read("x") + width + read("end");
    if (line.items && line.x + wall.gap + outer > measure + 1 / 64)
      line = { top: line.top + line.height + wall.row, x: 0, height: 0, items: 0 };
    const left = line.x + (line.items ? wall.gap : 0) + read("x");
    const height = width / ratio(works[index]);
    boxes.push({ left, right: left + width, top: line.top + read("y"), bottom: line.top + read("y") + height });
    line.x = left + width + read("end");
    line.height = Math.max(line.height, read("y") + height + GALLERY_RAIL);
    line.items++;
  }
  return boxes;
}

test("every wall hangs every work once, in order, with the first row level", () => {
  for (const [label, works] of Object.entries(sets))
    for (const name of Object.keys(GALLERY_WALLS))
      for (const density of DENSITIES) {
        const plan = planGalleryWall(works, name, density);
        assert.equal(plan.at(-1).end, works.length, label);
        let at = 0;
        for (const group of plan) {
          assert.equal(group.start, at);
          at = group.end;
          let item = group.start;
          for (const count of group.shape) {
            if (count === 2) {
              assert.ok(ratio(works[item]) >= 1.2 && ratio(works[item + 1]) >= 1.2, "only landscapes are stacked");
            }
            item += count;
          }
        }
        assert.ok(plan[0].shape.every((count) => count === 1), "the first row is found by its shared top edge");
      }
});

test("groups fill the measure, never overlap or overflow, and every rail holds its controls", () => {
  for (const [label, works] of Object.entries(sets))
    for (const density of DENSITIES) {
      const styles = hangGallery(works, density);
      for (const [name, wall] of Object.entries(GALLERY_WALLS)) {
        const plan = planGalleryWall(works, name, density);
        for (const measure of [wall.narrow, wall.narrow + 37.3, wall.measure, WIDEST[name]]) {
          const boxes = layOut(works, styles, galleryHangGaps(density), name, measure);
          const where = `${label} ${density} ${name} ${measure}`;
          for (const [index, group] of plan.entries()) {
            const own = boxes.slice(group.start, group.end);
            const right = Math.max(...own.map((box) => box.right));
            const bottoms = [];
            let item = 0;
            for (const count of group.shape) bottoms.push(own[(item += count) - 1].bottom);
            assert.ok(Math.max(...bottoms) - Math.min(...bottoms) < 0.6, `${where}: columns end together`);
            assert.ok(right <= measure + 1 / 64, `${where}: no overflow`);
            if (index < plan.length - 1) {
              assert.ok(own.length === 1 || right > measure - 1, `${where}: the group fills the wall`);
              assert.ok(
                boxes[group.end].top >= Math.max(...own.map((box) => box.bottom)) + GALLERY_RAIL,
                `${where}: the next group starts below the rails`,
              );
            }
            if (own.length > 1)
              for (const box of own) assert.ok(box.right - box.left >= wall.tile - 0.6, `${where}: ${box.right - box.left}`);
          }
        }
      }
    }
});

test("the wall's rhythm: neighbours differ, and landscapes stack beside portraits", () => {
  for (const name of Object.keys(GALLERY_WALLS)) {
    const plan = planGalleryWall(GALLERY_ARTWORKS, name, "standard");
    const stacks = plan.filter((group) => group.shape.includes(2)).length;
    assert.ok(stacks >= 5, `${name}: ${stacks} stacks`);
    const shapes = new Set(plan.map((group) => group.shape.join()));
    assert.ok(shapes.size >= 4, `${name}: ${[...shapes]}`);
  }
  const [compact, standard, spacious] = ["compact", "standard", "spacious"].map(
    (density) => planGalleryWall(GALLERY_ARTWORKS, "desktop", density).length,
  );
  assert.ok(compact < standard && standard < spacious, "the reader's 標準・コンパクト・ゆったり still changes the wall");
  assert.ok(
    planGalleryWall(GALLERY_ARTWORKS, "phone", "spacious").every((group) => group.end - group.start === 1),
  );
});

test("the stylesheet uses the gaps, the rail and the widths the plan was made for", () => {
  for (const name of Object.keys(GALLERY_WALLS))
    assert.ok(css.includes(`gap: var(--hang-${name}-row) var(--hang-${name}-gap);`));
  assert.match(css, /@media \(max-width: 1020px\) \{[^@]*var\(--hang-tablet\)/);
  assert.match(css, /@media \(max-width: 540px\) \{[^@]*var\(--hang-phone\)/);
  assert.match(css, new RegExp(`& \\.gallery-work-hint \\{[^}]*height: ${GALLERY_RAIL}px;`));
  assert.match(css, /& \.gallery-favorite-toggle,[^{]*\{[^}]*width: 44px;[^}]*min-height: 44px;/);
  assert.match(css, /& \.discussion-trigger--gallery-card > span \{[^}]*inline-size: 44px;[^}]*block-size: 44px;/);
});

test("planning again keeps the prints that did not move, so late posts redraw few cards", () => {
  const hang = createGalleryHanger();
  const first = hang(GALLERY_ARTWORKS, "standard");
  const same = hang([...GALLERY_ARTWORKS], "standard");
  assert.ok(first.every((style, index) => style === same[index]));
  const posted = hang([...GALLERY_ARTWORKS, { width: 1024, height: 1536 }, { width: 1536, height: 1024 }], "standard");
  const kept = first.filter((style, index) => style === posted[index]).length;
  assert.ok(kept >= first.length * 0.75, `two posts at the end keep ${kept} of ${first.length} prints`);
  assert.notDeepEqual(hang(GALLERY_ARTWORKS, "compact"), first);
});

test("a title only takes room: the lower print of a stack, and no other, moves down by it", () => {
  const styles = hangGallery(GALLERY_ARTWORKS, "standard");
  for (const name of Object.keys(GALLERY_WALLS)) {
    const lower = new Set();
    for (const group of planGalleryWall(GALLERY_ARTWORKS, name, "standard")) {
      let at = group.start;
      for (const count of group.shape) {
        if (count === 2) lower.add(at + 1);
        at += count;
      }
    }
    for (const [index, style] of styles.entries())
      assert.equal(
        Object.entries(style).some(([key, value]) => key.startsWith(`--hang-${name}`) && value.includes("--hang-title")),
        lower.has(index),
        `${name} ${index}`,
      );
  }
  const page = readFileSync(new URL("../src/components/gallery/gallery-page.tsx", import.meta.url), "utf8");
  assert.match(page, /hangWorks\(works, display\.preferences\.density\)/, "the plan never sees the titles");
  assert.match(page, /useGalleryTitleRoom\(gridRef, works, titles\);/);
  // Chromium holds the reader's place through that only while the cards above
  // keep no transform after their arrival.
  assert.match(css, /& \.gallery-work\[data-gallery-enter="true"\] \{\s*animation-fill-mode: backwards;/);
});
