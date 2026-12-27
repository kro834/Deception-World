import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";
import test from "node:test";
import ts from "typescript";
import { SITE_PAGE_ENTRIES } from "../src/lib/site-page-registry.ts";
import * as sweetWar from "../src/lib/sweet-war.ts";
import { LIBRARY_ENTRIES, findLibraryLocation, searchLibrary } from "../src/lib/library-data.ts";
import { emptyLibrarySaved, toggleLibraryBookmark, addLibraryVisit, parseLibrarySaved } from "../src/lib/library-storage.ts";

const recovered = ["meta-unitas", "saga-cinema", "gallery-tours", "exhibition", "teloboros"];

test("every registry route has one library record and registered pages preserve existing copy", () => {
  assert.equal(new Set(SITE_PAGE_ENTRIES.map((page) => page.id)).size, SITE_PAGE_ENTRIES.length);
  assert.equal(
    new Set(SITE_PAGE_ENTRIES.map((page) => `${page.path}#${page.hash ?? ""}`)).size,
    SITE_PAGE_ENTRIES.length,
  );
  for (const page of SITE_PAGE_ENTRIES) {
    assert.ok(existsSync(new URL(`../src/routes${page.path}.tsx`, import.meta.url)), page.path);
    assert.equal(LIBRARY_ENTRIES.filter((entry) => entry.id === page.id).length, 1);
    if (recovered.includes(page.id)) {
      const route = readFileSync(new URL(`../src/routes${page.path}.tsx`, import.meta.url), "utf8");
      assert.ok(route.includes(page.title), `${page.id} retains the published title`);
      assert.ok(route.includes(page.description), `${page.id} reuses the published description`);
      assert.ok(searchLibrary(page.title, "page").some((entry) => entry.id === page.id));
      assert.equal(findLibraryLocation(page.path)?.id, page.id);
    }
  }
});

test("new page records participate in bookmarks and history without invalidating existing records", () => {
  let saved = toggleLibraryBookmark(emptyLibrarySaved(), "saga");
  for (const [index, id] of recovered.entries()) {
    saved = toggleLibraryBookmark(saved, id);
    saved = addLibraryVisit(saved, id, 1000 + index);
  }
  const restored = parseLibrarySaved(JSON.stringify(saved));
  assert.deepEqual(restored.bookmarks, ["saga", ...recovered]);
  assert.deepEqual(restored.recent.map(({ id }) => id), [...recovered].reverse());
});

function recordArt() {
  const exports = {};
  runInNewContext(ts.transpileModule(readFileSync(new URL("../src/lib/record-art.ts", import.meta.url), "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS },
  }).outputText, {
    exports,
    require: (specifier) => {
      if (specifier === "./sweet-war.ts") return sweetWar;
      assert.equal(specifier, "./name-breaks");
      return { nameWords: (value) => [value] };
    },
  });
  return exports;
}

test("new library/search cards use the existing page artwork instead of anonymous fallback plates", () => {
  const exports = recordArt();
  for (const [path, src] of [
    ["/meta-unitas-saga", "/meta-unitas-saga-20261023/middle-640.webp"],
    ["/rexonance-saga-s-quasar", "/teloboros-saga/menu.webp?v=20261205"],
    ["/saga-cinema", "/saga-cinema-assets/chapter-4.jpg"],
    ["/gallery-tours", "/gallery/g84-480.webp"],
    ["/exhibition", "/gallery/g01-480.webp"],
    // 2026-11-23: owner removed the DOGS archive (「DOGS archiveは消して」)
  ]) {
    assert.equal(exports.pathArt(path).src, src);
    assert.ok(existsSync(new URL(`../public${src}`, import.meta.url)), src);
  }
});

test("each Dream case shows its own picture in the search, as it does in the library", () => {
  const { documentArt, pathArt } = recordArt();
  for (const no of [0, 1, 2, 3, 4, 5, 6]) {
    const hash = `dream-case-${no}`;
    const { src } = documentArt({ id: hash, category: "story", to: "/dream-chapter", hash }, no + 1);
    assert.ok(src, hash);
    assert.equal(src, pathArt("/dream-chapter", hash).src);
    assert.ok(existsSync(new URL(`../public${src}`, import.meta.url)), src);
  }
});

test("the library metadata dependency graph imports no heavy page, story or artwork data", () => {
  for (const file of ["site-page-registry", "dream-chapter-index", "sweet-war"]) {
    const source = readFileSync(new URL(`../src/lib/${file}.ts`, import.meta.url), "utf8");
    const imports = source.match(/^import\s.+$/gm) ?? [];
    assert.deepEqual(
      imports,
      file === "site-page-registry"
        ? ['import { SWEET_WAR_STATUS, SWEET_WAR_TITLE } from "./sweet-war.ts";']
        : [],
    );
  }
});

test("Sweet War and the Final Stage record have distinct artwork and bookmark destinations", () => {
  const { pathArt, documentArt } = recordArt();
  const path = "/final-stage";
  const entrance = findLibraryLocation(path);
  const archive = findLibraryLocation(path, "#archive");
  assert.equal(entrance.id, "sweet-war");
  assert.equal(entrance.title, sweetWar.SWEET_WAR_TITLE);
  assert.equal(entrance.description, sweetWar.SWEET_WAR_STATUS);
  assert.equal(archive.id, "final");
  assert.equal(archive.hash, "archive");
  assert.equal(findLibraryLocation(path, "#top"), entrance);
  for (const hash of ["#story", "#characters", "#fst-cast-tab-yuma", "#realm-royal"])
    assert.equal(findLibraryLocation(path, hash), archive, hash);
  assert.deepEqual(searchLibrary("Sweet War", "page").map(({ id }) => id), ["sweet-war"]);
  assert.deepEqual(searchLibrary("ファイナルステージ", "page").map(({ id }) => id), ["final"]);
  assert.equal(pathArt(path).src, sweetWar.SWEET_WAR_LOGO);
  assert.equal(pathArt(path, "top").src, sweetWar.SWEET_WAR_LOGO);
  assert.equal(
    documentArt({ id: "page-sweet-war", category: "pages", to: path, hash: "top" }, 1).src,
    sweetWar.SWEET_WAR_LOGO,
  );
  const archiveSource = "/rider-far-from-saga-max-delivery-640.webp";
  assert.equal(pathArt(path, "archive").src, archiveSource);
  assert.equal(
    documentArt({ id: "site-final-stage-archive", category: "pages", to: path, hash: "archive" }, 1).src,
    archiveSource,
  );
  const saved = toggleLibraryBookmark(toggleLibraryBookmark(emptyLibrarySaved(), "final"), "sweet-war");
  assert.deepEqual(parseLibrarySaved(JSON.stringify(saved)).bookmarks, ["final", "sweet-war"]);
});
