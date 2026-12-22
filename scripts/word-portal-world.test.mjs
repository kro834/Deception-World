import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import ts from "typescript";
import {
  WORLD_EPISODE_NOTES,
  WORLD_GLOSSARY,
  WORLD_LOCATIONS,
} from "../src/components/world/world-annex-data.ts";
import { EPISODE_ROUTE_META } from "../src/lib/episode-route-meta.ts";
import { WORD_PORTAL_GLOSSARY, WORD_PORTAL_PLACES } from "../src/lib/word-portal-terms.ts";
import { WORD_PORTAL_PLATES } from "../src/lib/word-portal-plates.generated.ts";
import { buildWordPortalWorld } from "./build-word-portal-world.mjs";

const src = fileURLToPath(new URL("../src/", import.meta.url));
const read = (path) => readFileSync(resolve(src, path), "utf8");

test("the portal's public names and plate excerpts are current with the World annex", () => {
  for (const [name, contents] of Object.entries(buildWordPortalWorld())) {
    assert.equal(read(`lib/${name}`), contents, "run node scripts/build-word-portal-world.mjs");
  }
  assert.deepEqual(
    EPISODE_ROUTE_META.map(({ no, title }) => [no, title]),
    WORLD_EPISODE_NOTES.map(({ no, title }) => [no, title]),
    "episode return labels still have the same titles",
  );
});

test("unpublished entries are absent from both the public terms and their previews", () => {
  const base = {
    roster: [{ name: "案内人", id: "guide", to: "/characters/guide" }],
    locations: [{ name: "広場", text: "公開の場所" }],
    entries: [{ term: "門", body: ["公開の言葉"] }],
  };
  const visible = buildWordPortalWorld(base);
  const mixed = buildWordPortalWorld({
    roster: [
      ...base.roster,
      { name: "未公開人物", id: "pending", to: "/characters/pending" },
      { name: "別の入口", id: "other", to: "/world" },
    ],
    locations: [...base.locations, { name: "？？", text: "先の章" }],
    entries: [...base.entries, { term: "非公開用語", body: ["伏せた本文"] }],
  });
  assert.match(visible["word-portal-world.generated.ts"], /案内人/);
  assert.match(visible["word-portal-plates.generated.ts"], /公開の場所/);
  assert.match(visible["word-portal-plates.generated.ts"], /公開の言葉/);
  assert.deepEqual(mixed, visible);
});

test("every published place and term opens at once on its own original text, before any request", () => {
  // Run the real head reader. The dossier loaders must stay idle on a plate.
  const exports = {};
  runInNewContext(
    ts.transpileModule(read("components/portal/word-portal-heads.ts"), {
      compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
    }).outputText,
    {
      exports,
      require: (id) => {
        if (id === "@/lib/word-portal-plates.generated") return { WORD_PORTAL_PLATES };
        if (id === "@/lib/chunk-retry.js")
          return { keepRetriedImport: () => () => assert.fail(id) };
        return {};
      },
    },
  );
  const entries = [
    ...WORLD_LOCATIONS.map(({ name, text }) => [`place:${name}`, text]),
    ...WORLD_GLOSSARY.map(({ term, body }) => [`term:${term}`, body[0]]),
  ];
  const expected = new Map();
  for (const [key, text] of entries) {
    if (/[?？]{2}|未公開|非公開/.test(key)) {
      assert.ok(!WORD_PORTAL_PLATES.has(key), key);
    } else {
      expected.set(key, text);
    }
  }
  assert.deepEqual(WORD_PORTAL_PLATES, expected);
  assert.deepEqual([...WORD_PORTAL_PLACES, ...WORD_PORTAL_GLOSSARY].map((term) => term.key), [...expected.keys()]);
  for (const term of [...WORD_PORTAL_PLACES, ...WORD_PORTAL_GLOSSARY]) {
    const head = exports.wordPortalHeadNow(term);
    assert.equal(head.plate, true);
    assert.equal(head.name, term.name);
    assert.equal(head.text, expected.get(term.key));
    assert.equal(head, exports.wordPortalHeadNow(term));
  }
});

test("dossier links and their host do not pull in the full World annex", () => {
  // Follow static imports and re-exports, leaving dynamic dossier loads alone.
  const options = {
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    baseUrl: src,
    paths: { "@/*": ["*"] },
    allowJs: true,
  };
  const imports = new Map();
  function visit(path, seen) {
    if (seen.has(path)) return;
    seen.add(path);
    if (!imports.has(path)) {
      const deps = [];
      for (const decl of ts.createSourceFile(path, read(path), ts.ScriptTarget.Latest).statements) {
        if (!(ts.isImportDeclaration(decl) || ts.isExportDeclaration(decl))) continue;
        if (decl.importClause?.isTypeOnly || decl.isTypeOnly) continue;
        const id = decl.moduleSpecifier?.text;
        if (!id || !/^(?:@\/|\.)/.test(id) || /\.(?:css|webp|png|jpe?g|svg)(?:\?|$)/.test(id))
          continue;
        const file = ts.resolveModuleName(id, path, options, ts.sys).resolvedModule
          ?.resolvedFileName;
        assert.ok(file, `${path} imports ${id}`);
        deps.push(file);
      }
      imports.set(path, deps);
    }
    for (const file of imports.get(path)) visit(file, seen);
  }
  for (const page of [
    "world/manager-stub",
    "world/dante-page",
    "world/yoake-mamori-page",
    "portal/word-portal-host",
  ]) {
    const seen = new Set();
    visit(resolve(src, `components/${page}.tsx`), seen);
    assert.ok(seen.has(resolve(src, "lib/word-portal-world.generated.ts")), page);
    assert.equal(seen.has(resolve(src, "components/world/world-annex-data.ts")), false, page);
    assert.equal(
      seen.has(resolve(src, "lib/word-portal-plates.generated.ts")),
      page === "portal/word-portal-host",
      page,
    );
  }
});
