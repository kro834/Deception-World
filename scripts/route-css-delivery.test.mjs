import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { extname, relative } from "node:path";
import test from "node:test";

const root = new URL("../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

async function collectSourceFiles(directory) {
  const entries = await readdir(directory, { withFileTypes: true });
  const files = [];
  for (const entry of entries) {
    const path = new URL(`${entry.name}${entry.isDirectory() ? "/" : ""}`, directory);
    if (entry.isDirectory()) {
      files.push(...(await collectSourceFiles(path)));
    } else if ([".js", ".jsx", ".ts", ".tsx"].includes(extname(entry.name))) {
      files.push(path);
    }
  }
  return files;
}

const worldHead = await read("src/lib/world-head.ts");
const routeSources = Object.fromEntries(
  await Promise.all(
    [
      "src/routes/world.tsx",
      "src/routes/riders/$id.tsx",
      "src/routes/managers/lejas.tsx",
      "src/routes/managers/opus.tsx",
      "src/routes/managers/reemu.tsx",
      "src/routes/managers/rex-loi.tsx",
      "src/routes/managers/shuza.tsx",
      "src/routes/managers/zeus.tsx",
      "src/routes/characters/luna.tsx",
      "src/routes/characters/terra.tsx",
      "src/routes/dream-chapter.tsx",
      "src/routes/rexonance-saga.tsx",
      "src/routes/extreme-saga.tsx",
      "src/routes/final-stage.tsx",
      "src/routes/form-archive.tsx",
      "src/routes/download.tsx",
    ].map(async (path) => [path, await read(path)]),
  ),
);

test("route-only CSS is emitted as URLs instead of entering the root CSS graph", async () => {
  const sourceFiles = await collectSourceFiles(new URL("src/", root));
  const offenders = [];
  const dreamStyleOwners = [];
  for (const file of sourceFiles) {
    const source = await readFile(file, "utf8");
    const path = relative(root.pathname, file.pathname);
    if (/import\s+["'][^"']+\.css(?:\?[^"']*)?["'];?/.test(source)) {
      offenders.push(path);
    }
    if (/styles-dream-route(?:-finish)?\.css/.test(source)) dreamStyleOwners.push(path);
  }
  assert.deepEqual(offenders, []);
  assert.deepEqual(dreamStyleOwners, ["src/routes/dream-chapter.tsx"]);
});

test("shared world styles keep base-before-addon cascade order", () => {
  assert.match(worldHead, /styles-world-common\.css\?url/);
  assert.match(worldHead, /styles-world-addon\.css\?url/);
  assert.ok(
    worldHead.indexOf("WORLD_BASE_STYLESHEET_LINK,") <
      worldHead.indexOf("WORLD_ADDON_STYLESHEET_LINK,"),
  );
  assert.match(worldHead, /links:\s*stylesheetLinks/);

  for (const path of [
    "src/routes/world.tsx",
    "src/routes/riders/$id.tsx",
    "src/routes/managers/lejas.tsx",
    "src/routes/managers/opus.tsx",
    "src/routes/managers/reemu.tsx",
    "src/routes/managers/rex-loi.tsx",
    "src/routes/managers/shuza.tsx",
    "src/routes/managers/zeus.tsx",
    "src/routes/characters/luna.tsx",
    "src/routes/characters/terra.tsx",
  ]) {
    assert.match(routeSources[path], /create(?:World|Rider)Head/);
  }
});

test("Dream bundles keep the full route cascade on each side of the shared cinematic CSS", async () => {
  const dream = routeSources["src/routes/dream-chapter.tsx"];
  const cssImports = (source) =>
    [...source.matchAll(/@import "\.\/([^"\n]+\.css)";/g)].map((match) => match[1]);
  const [before, after] = await Promise.all([
    read("src/styles-dream-route.css"),
    read("src/styles-dream-route-finish.css"),
  ]);
  assert.match(dream, /WORLD_CORE_STYLESHEET_LINKS as WORLD_STYLESHEET_LINKS/);
  assert.deepEqual(
    [...dream.matchAll(/import (\w+) from "@\/([^"\n]+\.css)\?url";/g)].map((match) => match.slice(1)),
    [
      ["dreamRouteCssUrl", "styles-dream-route.css"],
      ["dreamRouteFinishCssUrl", "styles-dream-route-finish.css"],
    ],
  );
  assert.match(
    dream.replace(/\/\/[^\n]*/g, ""),
    /links:\s*\[\s*\.\.\.WORLD_STYLESHEET_LINKS,\s*\{ rel: "stylesheet", href: dreamRouteCssUrl \},\s*CINEMATIC_STYLESHEET_LINK,\s*\{ rel: "stylesheet", href: dreamRouteFinishCssUrl \},/,
  );
  assert.equal([...dream.matchAll(/\brel:\s*"stylesheet"/g)].length, 2);
  assert.deepEqual(cssImports(before), [
    "styles-dream-chapter.css",
    "styles-dream-film.css",
    "styles-dream-story.css",
    "styles-dream-taisho.css",
    "styles-dream-elevation.css",
    "styles-dream-annex.css",
    "styles-dream-arrival.css",
    "styles-dream-stage.css",
    "styles-dream-refinement.css",
    "styles-dream-extra.css",
    "styles-dream-kinema.css",
    "styles-dream-reader.css",
    "styles-dream-record-explorer.css",
    "styles-dream-programme.css",
    "styles-stage-dream.css",
    "styles-dream-lamplight.css",
    "styles-dream-zenith.css",
    "styles-dream-karakuri.css",
    "styles-dream-glossary-search.css",
    "styles-dream-archive-explore.css",
    "styles-dream-dossier-guide.css",
    "styles-tablet-reading.css",
    "styles-dream-chapter-stage.css",
    "styles-reading-astra.css",
    "styles-dream-gpu.css",
  ]);
  assert.deepEqual(cssImports(after), [
    "styles-dream-image-cinema.css",
    "styles-dream-cinema-effects.css",
    "styles-ring-dream.css",
    "styles-theme-video.css",
  ]);
});

test("special routes append their CSS after world base and addon styles", () => {
  const rexonance = routeSources["src/routes/rexonance-saga.tsx"];
  const extreme = routeSources["src/routes/extreme-saga.tsx"];
  const finalStage = routeSources["src/routes/final-stage.tsx"];
  const archive = routeSources["src/routes/form-archive.tsx"];
  const download = routeSources["src/routes/download.tsx"];

  assert.ok(
    rexonance.indexOf("...WORLD_STYLESHEET_LINKS") <
      rexonance.indexOf('{ rel: "stylesheet", href: rexonanceSagaCssUrl }'),
  );
  const rexonanceLink = extreme.indexOf('{ rel: "stylesheet", href: rexonanceSagaCssUrl }');
  const extremeLink = extreme.indexOf('{ rel: "stylesheet", href: extremeSagaCssUrl }');
  assert.ok(
    extreme.indexOf("...WORLD_STYLESHEET_LINKS") < rexonanceLink && rexonanceLink < extremeLink,
  );
  const finalStageRexonanceLink = finalStage.indexOf(
    '{ rel: "stylesheet", href: rexonanceSagaCssUrl }',
  );
  const finalStageLink = finalStage.indexOf('{ rel: "stylesheet", href: finalStageCssUrl }');
  assert.ok(
    finalStage.indexOf("...WORLD_STYLESHEET_LINKS") < finalStageRexonanceLink &&
      finalStageRexonanceLink < finalStageLink,
  );
  // Astra refines only the archive wrapper after its original chrome;
  // the iframe and the ordered World styles remain intact.
  // Owner (2026-10-27): append the approved command material after the existing archive wrapper.
  // Owner (2026-11-23, ring system): the route's ring sheet follows the command material, last.
  assert.match(archive, /links:\s*\[\s*\.\.\.WORLD_STYLESHEET_LINKS,\s*\{ rel: "stylesheet", href: formArchiveCssUrl \},\s*\{ rel: "stylesheet", href: cinemaArchiveAstraCssUrl \},\s*\{ rel: "stylesheet", href: commandArchiveCssUrl \},\s*(?:\/\/[^\n]*\n\s*)*\{ rel: "stylesheet", href: ringArchiveCssUrl \},?\s*\]/);
  // The download page gets its own sheet after the addon sheet.
  assert.match(
    download,
    // 2026-11-23 (ring system): the page's ring sheet follows, last.
    /stylesheetLinks:\s*\[\s*WORLD_ADDON_STYLESHEET_LINK,\s*\{ rel: "stylesheet", href: downloadCssUrl \},\s*\{ rel: "stylesheet", href: commandSupportCssUrl \},\s*(?:\/\/[^\n]*\n\s*)*\{ rel: "stylesheet", href: ringArchiveCssUrl \},?\s*\]/,
  );
});
