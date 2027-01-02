import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";
import sharp from "sharp";
import discussionAssets from "../src/lib/discussion/image-assets.generated.ts";
import { recoverRiderArt, riderArtCandidates } from "../src/lib/world-rider-images.ts";

/* World and opening finishing sweep (2026-10-03). Each pin keeps one fix:
   the topbar sigil at 561-760px, the first-view warm-ups of the rider art and
   the archive's other tabs, the film scan standing down on typed headings,
   the opening deck's one-line label at 361-389px, and the annex's breaks
   (rider-name roles, the location names, the episode lines). */

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const strip = (css) => css.replace(/\/\*[\s\S]*?\*\//g, "");
const mirage = strip(read("src/styles-world-mirage.css"));
const reveal = strip(read("src/styles-world-reveal.css"));
const opening = strip(read("src/styles-opening-elevation.css"));
const annexCss = strip(read("src/styles-world-annex.css"));
const home = read("src/components/world/world-home.tsx");
const annex = read("src/components/world/world-annex.tsx");
const warm = read("src/components/world/world-swap-warmups.ts");
const other = read("src/components/world/other-artwork-card.tsx");

test("561-760px: the topbar hides the brand's wordmark, never its sigil", () => {
  const block = mirage.slice(mirage.indexOf("@media (min-width: 561px) and (max-width: 760px)"));
  assert.match(
    block,
    /^@media \(min-width: 561px\) and \(max-width: 760px\) \{\s*\.site-shell\.film-edition\.mirage-edition \.brand > span:not\(\.brand-sigil\) \{\s*display: none;/,
  );
  assert.doesNotMatch(mirage, /\.brand > span \{\s*display: none/);
});

test("first views of the rider rail and the archive tabs paint their pictures: one mount effect warms them", () => {
  assert.match(home, /import \{ warmWorldSwaps \} from "\.\/world-swap-warmups";/);
  assert.equal(home.match(/warmWorldSwaps\(/g)?.length, 1);
  assert.match(
    home,
    /useEffect\(\s*\(\) =>\s*warmWorldSwaps\(\s*shellRef\.current \?\? document,\s*RIDERS\.map\(\(rider\) => rider\.img\),\s*riderTabRef\.current,\s*\),\s*\[\],\s*\);/,
  );
  assert.doesNotMatch(home, /new Image\(/);
  // The warm-up asks for the painted element's own candidates.
  assert.match(home, /src=\{r\.img\}\s*\{\.\.\.riderArtCandidates\(r\.img\)\}/);
  assert.match(home, /import \{ recoverRiderArt, riderArtCandidates \} from "@\/lib\/world-rider-images";/);
  assert.match(warm, /import \{ riderArtCandidates \} from "@\/lib\/world-rider-images";/);
  assert.match(warm, /warmRexonanceStages\(riderConsole, order, riderArtCandidates\)/);
  // Every picture the REVERSE and RELATED panels mount, and nothing else.
  const panels = home.slice(home.indexOf('id="manager-panel-1"'), home.indexOf("</GuardedLink>\n                  {Array.from({ length: 1 }"));
  const sources = [...panels.matchAll(/src="(\/[^"]+)"/g)].map((m) => m[1]);
  const thumbs = [...other.matchAll(/thumb: "([^"]+)"/g)].map((m) => m[1]);
  const listed = [...warm.matchAll(/"(\/character-[^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual([...new Set([...sources, ...thumbs])].sort(), [...new Set([...listed, ...thumbs])].sort());
  assert.match(warm, /\.\.\.OTHER_ARTWORK\.map\(\(artwork\) => artwork\.thumb\)/);
  // Near the block only, one at a time, at low priority (the helper), never
  // in economy rendering, and the shown rider is never fetched twice.
  assert.match(warm, /import \{ warmRexonanceStages \} from "@\/lib\/warm-rexonance-stages";/);
  assert.match(warm, /if \(document\.documentElement\.dataset\.worldEffects === "economy"\) return \(\) => \{\};/);
  assert.match(warm, /\.slice\(0, riderArt\.length - 1\)/);
  assert.match(warm, /root\.querySelector\("\.riders-section \.rider-console"\)/);
  assert.match(warm, /root\.querySelector\("#manager-archive"\)/);
});

test("02 RIDERS: compact portraits match the supplied art and cover the narrow 1x panel", async () => {
  const riders = home.slice(home.indexOf("const RIDERS = ["), home.indexOf("const COLUMNS ="));
  const files = [...riders.matchAll(/img: "([^"]+)"/g)].map((match) => match[1]);
  assert.equal(files.length, 8);
  const image = (file) => sharp(fileURLToPath(new URL(`../public${file}`, import.meta.url))).metadata();
  for (const file of files) {
    const full = file.replace(/\.jpe?g$/i, ".webp");
    const delivery = riderArtCandidates(file);
    assert.ok(discussionAssets[file], file);
    assert.equal(discussionAssets[full], discussionAssets[file]);
    if (file === "/rider-loa.jpeg" || file === "/rider-realm.jpeg") {
      assert.deepEqual(delivery, { srcSet: full }, "Lore and Realm keep their full files");
      continue;
    }
    const small = full.replace(/\.webp$/, "-400.webp");
    const [tile, original] = await Promise.all([image(small), image(full)]);
    assert.equal(tile.width, 400);
    assert.equal(discussionAssets[small], discussionAssets[file]);
    assert.ok(tile.width / tile.height <= 4 / 5);
    assert.ok(tile.height >= 470);
    assert.deepEqual(delivery, {
      srcSet: `${small} 400w, ${full} ${original.width}w`,
      sizes: "(max-width: 560px) max(380px, 94vw), 100vw",
    });
  }
});

test("02 RIDERS: only a failed visible 400w file falls back once, keeping the JPEG src", () => {
  assert.match(home, /onError=\{i === riderTab \? \(event\) => recoverRiderArt\(event\.currentTarget\) : undefined\}/);
  const active = home.slice(home.indexOf("syncRail(riderRail.current, riderTab)")).split("}, [riderTab]);")[0];
  assert.match(active, /if \(riderTab !== riderTabRef\.current\) return;/);
  assert.match(active, /#rider-active-panel \.rider-visual img\.is-on/);
  assert.match(active, /if \(image\?\.complete && image\.naturalWidth === 0\) recoverRiderArt\(image\)/);
  assert.doesNotMatch(warm, /recoverRiderArt/);
  const source = "/rider-saga-portrait-20261223.jpeg";
  const full = source.replace(".jpeg", ".webp");
  const small = source.replace(".jpeg", "-400.webp");
  const baseURI = "http://127.0.0.1/world";
  const changes = [];
  const image = {
    baseURI,
    getAttribute: (name) => (name === "src" ? source : null),
    removeAttribute: (name) => changes.push(name),
    srcset: riderArtCandidates(source).srcSet,
  };
  for (const file of [full, "/rider-vandal-thumbnail-20260827-400.webp", ""]) {
    image.currentSrc = file && new URL(file, baseURI).href;
    recoverRiderArt(image);
    assert.equal(image.srcset, riderArtCandidates(source).srcSet);
  }
  image.currentSrc = new URL(small, baseURI).href;
  recoverRiderArt(image);
  assert.equal(image.srcset, full);
  recoverRiderArt(image); // A second event for the discarded candidate.
  image.currentSrc = new URL(full, baseURI).href;
  recoverRiderArt(image);
  assert.deepEqual(changes, ["sizes"]);
});

test("a typed heading writes itself: the film scan stands down on it", () => {
  assert.match(
    reveal,
    /\.site-shell\.film-edition\.mirage-edition \[data-text-reveal\] > \.film-text-scan \{\s*display: none;\s*\}/,
  );
  // The typed headings keep the scan element (FilmTextScan) in their markup.
  assert.equal(home.match(/<h2 data-film-reveal data-text-reveal="heading"[^>]*>\s*<FilmTextScan \/>/g)?.length, 4);
});

test("361-389px portrait: ENTER THE WORLD keeps one line beside もう一度", () => {
  const block = opening.slice(opening.indexOf("@media (min-width: 361px) and (max-width: 389px) and (orientation: portrait)"));
  assert.match(
    block,
    /^@media \(min-width: 361px\) and \(max-width: 389px\) and \(orientation: portrait\) \{\s*\.cine-btn \{\s*padding-inline: 0\.8rem;\s*\}\s*\.cine-btn-primary \{\s*letter-spacing: 0\.08em;\s*white-space: nowrap;\s*\}\s*\}/,
  );
  // Still 12px (the phones' size), still at least 44px tall elsewhere.
  assert.match(opening, /@media \(max-width: 700px\) \{\s*\.cine-btn \{\s*padding-inline: 1\.1rem;\s*\}\s*\.cine-btn-primary \{\s*font-size: 12px;/);
});

test("the annex breaks between words: rider-name roles, location names, episode lines", () => {
  assert.match(annex, /import \{ DisplayName \} from "@\/components\/name-text";/);
  assert.match(annex, /<p className="wa-role">\s*<DisplayName value=\{entry\.role\} \/>\s*<\/p>/);
  assert.match(
    annexCss,
    /@media \(min-width: 900px\) \{\s*\.site-shell\.film-edition\.mirage-edition \.wa-locations li \{\s*grid-template-columns: 56px minmax\(11\.5rem, 0\.28fr\) minmax\(0, 1fr\);/,
  );
  assert.match(
    annexCss,
    /\.site-shell\.film-edition\.mirage-edition \.wa-episodes \.wa-quote blockquote p \{\s*text-wrap: balance;\s*\}/,
  );
});
