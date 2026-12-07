import assert from "node:assert/strict";
import test from "node:test";
import ts from "typescript";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const source = readFileSync(
  new URL("../src/components/gallery/gallery-grid-image.ts", import.meta.url),
  "utf8",
);
const code = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
}).outputText;
const exports = {};
runInNewContext(code, {
  exports,
  require(module) {
    assert.equal(module, "../../lib/auto-sized-image.ts");
    return { autoSizedImageRef: (sizes) => ({ sizes }) };
  },
});

function row(top, { complete = false, width = 200, height = 200 } = {}) {
  const image = { complete, fetchPriority: "auto", loading: "lazy" };
  let measurements = 0;
  return {
    image,
    get measurements() {
      return measurements;
    },
    getBoundingClientRect: () => {
      measurements++;
      return { top, width, height };
    },
    querySelector: (selector) => (selector === "img" ? image : null),
  };
}

test("prioritizes only unfinished images in the first laid-out row", () => {
  const a = row(420);
  const b = row(420.5);
  const cached = row(420, { complete: true });
  const below = row(780);
  const hidden = row(420, { width: 0 });
  const grid = { children: [a, b, cached, below, hidden] };

  assert.equal(exports.prioritizeGalleryFirstRow(grid), 2);
  assert.equal(a.image.fetchPriority, "high");
  assert.equal(a.image.loading, "eager");
  assert.equal(b.image.fetchPriority, "high");
  assert.equal(b.image.loading, "eager");
  assert.equal(cached.image.fetchPriority, "auto");
  assert.equal(cached.image.loading, "lazy");
  assert.equal(below.image.fetchPriority, "auto");
  assert.equal(hidden.image.fetchPriority, "auto");
  assert.equal(below.measurements, 1);
  assert.equal(hidden.measurements, 0);
});

test("uses the current DOM row after filtering and preserves an empty grid", () => {
  const filteredFirst = row(200);
  const grid = { children: [filteredFirst] };
  assert.equal(exports.prioritizeGalleryFirstRow(grid), 1);
  assert.equal(exports.prioritizeGalleryFirstRow({ children: [] }), 0);
  assert.equal(exports.prioritizeGalleryFirstRow(null), 0);
});

test("only the two collection entry links trigger first-row priority", () => {
  const page = readFileSync(
    new URL("../src/components/gallery/gallery-page.tsx", import.meta.url),
    "utf8",
  );
  assert.equal(
    (page.match(/onClick=\{\(\) => prioritizeGalleryFirstRow\(gridRef\.current\)\}/g) ?? []).length,
    2,
  );
  assert.match(page, /window\.location\.hash === "#gallery-collection"/);
  assert.match(page, /window\.addEventListener\("hashchange", prioritizeLinkedCollection\)/);
});
