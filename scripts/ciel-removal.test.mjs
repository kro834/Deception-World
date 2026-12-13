import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";

/* Owner (2026-11-30): 「このシエルと六詠のタブは消して」. The former シエル page
   (/characters/ciel) and RE DIVE's 六詠 list were deleted whole; the fifth
   Dog's card in the World's Dogs tab (DOG_ARTWORK) is all that remains of him
   outside the Dream chapter and the button. This guard keeps the page from
   coming back through a stray link, route, cut-in, search record or file. */

const root = fileURLToPath(new URL("../", import.meta.url));
const exists = (path) => existsSync(join(root, path));
const read = (path) => readFileSync(join(root, path), "utf8");
const walk = (dir, accept, out = []) => {
  for (const entry of readdirSync(join(root, dir), { withFileTypes: true })) {
    const path = `${dir}/${entry.name}`;
    if (entry.isDirectory()) walk(path, accept, out);
    else if (accept(path)) out.push(path);
  }
  return out;
};

test("the page, its sheet, its route and its guard are deleted", () => {
  for (const path of [
    "src/routes/characters/ciel.tsx",
    "src/components/world/ciel-page.tsx",
    "src/styles-ciel.css",
    "scripts/ciel-page.test.mjs",
  ])
    assert.equal(exists(path), false, path);
  assert.doesNotMatch(read("src/routeTree.gen.ts"), /characters\/ciel|CharactersCielRoute/);
  const publicFiles = readdirSync(join(root, "public"));
  assert.deepEqual(
    publicFiles.filter((name) => /^ciel-(illustration|thumb)-20260924/.test(name)),
    [],
    "the green-haired illustration's files",
  );
});

test("no source file, browser script or route list links the removed page", () => {
  const sources = walk("src", (path) => /\.(tsx?|css)$/.test(path) && !path.endsWith("routeTree.gen.ts"));
  const tools = [
    ...walk("scripts", (path) => /\/(verify|inspect)-[^/]*\.mjs$/.test(path)),
    "scripts/font-subsets/crawl.mjs",
    "scripts/font-subsets/route-chars.json",
  ];
  for (const path of [...sources, ...tools]) {
    const text = read(path);
    assert.doesNotMatch(text, /\/characters\/ciel\b/, `${path} names the removed page`);
    assert.doesNotMatch(text, /RE_DIVE_RIKUEI_NAV|(?<!dream-)person-ciel/, `${path} names its removed data`);
  }
});

test("his cut-in, launcher tile and record are gone from the shared gate and indexes", () => {
  const gate = read("src/components/load-gate-controller.tsx");
  assert.doesNotMatch(gate, /"ciel"|ciel-cutin|ciel-ribbons/);
  assert.doesNotMatch(read("src/styles-world/22.css"), /ciel-(cutin|sky|ribbons|star)|cielRibbon|cielStar/);
  const thumbnails = read("src/lib/thumbnail-images.ts");
  assert.doesNotMatch(thumbnails, /ciel-(illustration|thumb)-20260924|CIEL_THUMBNAIL|CIEL_PORTRAIT\b/);
  assert.doesNotMatch(read("src/lib/record-art.ts"), /ciel-(illustration|thumb)/);
  assert.doesNotMatch(read("src/components/search/search-data.ts"), /person-ciel|characters\/ciel/);
  assert.doesNotMatch(read("src/lib/library-data.ts"), /characters\/ciel/);
  // The world map keeps the Dream chapter's シエル, not a dossier path for him.
  assert.doesNotMatch(read("src/lib/world-map-data.ts"), /characters\/\$\{/);
});
