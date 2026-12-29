import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join, posix } from "node:path";
import { fileURLToPath } from "node:url";
import { EPISODE_TEASER_PRINTS } from "../src/lib/episode-teaser-images.ts";
import {
  EPISODE_THUMBNAILS,
  LAUNCHER_TILE_IMAGES,
  MANAGER_THUMBNAILS,
  PORTRAIT_THUMBNAILS,
  POSTER_IMAGES,
  TITLE_LOGO_IMAGES,
} from "../src/lib/thumbnail-images.ts";
import {
  FAR_FROM_SAGA_ARTWORK,
  FAR_FROM_SAGA_ULTRA_BASE,
} from "../src/lib/far-from-saga-artwork.ts";
import { FAR_FROM_ULTRA_ART, farFromUltraSrc } from "../src/lib/far-from-ultra-art.ts";
import {
  ILLUSIONCULUM_ARTWORK,
  ILLUSIONCULUM_FORM_ORDER,
  ILLUSIONCULUM_HERO,
  illusionculumCutout,
} from "../src/lib/illusionculum-saga-artwork.ts";
import { UNITAS_DRIVER } from "../src/lib/meta-unitas-driver-assets.js";
import { META_UNITAS_RX_DRIVER_STANDIN } from "../src/lib/meta-unitas-rx-suit.ts";
import { META_UNITAS_ARTWORK } from "../src/lib/meta-unitas-saga-artwork.ts";
import { INDEX_ART_IMAGES } from "../src/lib/record-images.ts";
import { FORM_RECORD_IMAGES } from "../src/lib/record-form-images.ts";
import { GALLERY_WORK_IDS } from "../src/lib/gallery-route-search.ts";
import { GALLERY_ARTWORKS } from "../src/components/gallery/gallery-data.ts";
import { galleryWallPrint } from "../src/components/gallery/gallery-wall-print.ts";
import { tourCoverPrints } from "../src/components/gallery-tours/tour-data.ts";
import { discussionEpisodeImage } from "../src/lib/discussion/contract.ts";
import { discussionGalleryTarget } from "../src/lib/discussion/registry.ts";
import { archiveForms, REXONANCE_REPLACEMENTS } from "./build-archive-thumbs.mjs";
import { mergeConfirmedReprints, revisionArtworkTargets } from "./discussion-image-revisions.mjs";
import { confirmedDiscussionReprints } from "./discussion-image-reprints.mjs";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = join(root, "src/lib/discussion/image-assets.generated.ts");
const publicFile = (path) => join(root, "public", path.slice(1));
// Literal public paths, including candidates inside srcset strings.
const imagePath =
  /(?<=[\s"'(`])\/(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+\.(?:avif|gif|jpe?g|png|webp)(?=[\s"'?)`#,])(?<!\/\.)/g;
const extension = /\.(?:avif|gif|jpe?g|png|webp)$/;
const artworkPath = /^\/(?:[a-z0-9_-]+\/)*[a-z0-9_.-]+\.(?:avif|gif|jpe?g|png|webp)$/;
const internal =
  /^\/(?:__grok\/|ciel-(?:button-|inferno-|sequin-|sequin-studio-)|(?:zeus-button|logo-sharp|app-icon|favicon)\b)|(?:^|\/)(?:draft|hidden|private|secret|unpublished)(?:[./_-]|$)/;
const referenced = new Set();
const explicitSources = new Set();
const sourceReferences = new Set();
const aliases = new Map();
const explicitTargets = new Map();

function isPublishedFile(source) {
  return artworkPath.test(source) && !internal.test(source) && existsSync(publicFile(source));
}

function add(source) {
  if (isPublishedFile(source)) referenced.add(source);
}

function references(content) {
  for (const [path] of content.matchAll(imagePath)) {
    if (!isPublishedFile(path)) continue;
    referenced.add(path);
    sourceReferences.add(path);
  }
}

function scan(directory) {
  for (const entry of readdirSync(join(root, directory), { withFileTypes: true })) {
    const file = join(directory, entry.name);
    if (entry.isDirectory()) scan(file);
    // Addresses worked out from the libraries below: other sizes of artworks
    // that have their targets, never artworks of their own.
    else if (entry.name === "search-art-grounds.generated.ts") continue;
    else if (/\.(?:tsx?|jsx?|css)$/.test(file) && !/\.d\.ts$/.test(file))
      references(readFileSync(join(root, file), "utf8"));
  }
}

function sameArtwork(source, rendition) {
  add(source);
  if (source !== rendition && isPublishedFile(source) && isPublishedFile(rendition)) {
    explicitSources.add(source);
    aliases.set(rendition, source);
  }
}

function relatedImageSets(entries) {
  for (const [key, set] of Object.entries(entries)) {
    if (artworkPath.test(key)) sameArtwork(set.source, key);
    for (const variant of set.variants) sameArtwork(set.source, variant.path);
  }
}

// The published React pages, and the libraries that author their art. Restrict
// the source inputs: animation atlases, fixtures, draft documents and loose
// files in public/ cannot nominate discussion targets.
scan("src/routes");
scan("src/components");
// The new illuminated driver has its own print. Preserve discussion links
// to the original plate after its URL moved out of the entry loader.
add(META_UNITAS_RX_DRIVER_STANDIN);
add(UNITAS_DRIVER);
for (const name of [
  "asset-loader",
  "dossier-images",
  "extreme-fightcard",
  "far-from-saga-artwork",
  "illusionculum-saga-artwork",
  "menu-page-context",
  "meta-unitas-saga-artwork",
  "record-art",
  "rexonance-images",
  "rexonance-site-artwork",
  "world-head",
]) {
  const path = ["ts", "js"].map((ext) => join(root, `src/lib/${name}.${ext}`)).find(existsSync);
  references(readFileSync(path, "utf8"));
}
for (const archive of ["saga", "realm"]) {
  const html = readFileSync(publicFile(`/${archive}-form-archive-embedded.html`), "utf8");
  references(html);
}

for (const sets of [
  EPISODE_THUMBNAILS,
  LAUNCHER_TILE_IMAGES,
  MANAGER_THUMBNAILS,
  PORTRAIT_THUMBNAILS,
  POSTER_IMAGES,
  TITLE_LOGO_IMAGES,
  INDEX_ART_IMAGES,
  FORM_RECORD_IMAGES,
])
  relatedImageSets(sets);

// The one index tile the pages name in full (record-art.tsx UPRIGHT).
sameArtwork("/poster-card-03-delivery.webp", "/record-art/tile-world-720.webp");

// Login returns match a missing teaser by its tab before mounting the panel.
for (const [source, print] of EPISODE_TEASER_PRINTS) sameArtwork(source, print);

for (const { archive, art, id, thumb } of archiveForms())
  sameArtwork(REXONANCE_REPLACEMENTS[`${archive}:${id}`] ?? art, thumb);

// The shared search fallback is Lejas's full-length illustration, while
// the supplied thumbnail renditions are the close portrait.
for (const rendition of [
  "/manager-lejas-portrait-thumb.jpeg",
  "/manager-lejas-portrait-thumb.webp",
  "/manager-lejas-portrait-thumb-480.webp",
]) {
  sameArtwork("/manager-lejas-portrait.jpeg", rendition);
}

const gallery = JSON.parse(readFileSync(publicFile("/gallery/asset-manifest.json"), "utf8"));
const galleryIds = new Set(GALLERY_WORK_IDS);
const galleryHashes = new Map();
for (const item of gallery.items) {
  if (!galleryIds.has(item.id)) continue;
  const target = discussionGalleryTarget(item.id);
  for (const print of tourCoverPrints(item.id)) {
    if (isPublishedFile(print.path)) explicitTargets.set(print.path, target);
  }
  const wall = GALLERY_ARTWORKS.find((work) => work.id === item.id);
  const wallPrint = wall && galleryWallPrint(wall);
  if (wallPrint && isPublishedFile(wallPrint.path)) explicitTargets.set(wallPrint.path, target);
  if (!galleryHashes.has(item.sourceSha256)) galleryHashes.set(item.sourceSha256, target);
  for (const { path, sha256 } of item.variants) {
    if (!isPublishedFile(path)) continue;
    if (!galleryHashes.has(sha256)) galleryHashes.set(sha256, target);
    explicitTargets.set(path, target);
  }
}
const g68Detail = JSON.parse(readFileSync(publicFile("/gallery/detail/g68/manifest.json"), "utf8"));
for (const { path } of g68Detail.tiles) {
  if (isPublishedFile(path)) explicitTargets.set(path, "image:gallery-g68");
}

// These statically published families are referenced by URL templates in
// their owning viewers. Only artwork files enter the register.
const templatedAssets = {
  "/episodes": /^\d{2}\/still-\d{2}(?:-thumb)?\.webp$/,
  "/far-from-saga-20261022": /^(?:middle|high|xhigh|max|ultra|ultra-base)(?:-tile)?-\d+\.webp$/,
  "/illusionculum-saga-20261023":
    /^(?:hero|standard|more|ultra|ultra-more|cutout-[a-z-]+|detail-[a-z-]+)(?:-tile)?-\d+\.webp$/,
  "/meta-unitas-saga-20261023": /^(?:middle|ultra|hero)(?:-tile)?-\d+\.webp$/,
  "/teloboros-saga": /^(?:(?:max|ultra)-portrait(?:-640)?|(?:ultra-)?armor(?:-small)?|menu)\.webp$/,
  "/far-from-ultra-20261022": /^(?:max|ultra|ultra-interface)-\d+\.webp$/,
  "/saga-cinema-assets":
    /^(?:chapter-\d|saga-logo-[a-z0-9]+|menu-thumbnail(?:-20261012)?)\.(?:jpg|webp)$/,
  "/work-posters": /^(?:dream|final|world)-[1-3]-\d+\.webp$/,
};
for (const [directory, pattern] of Object.entries(templatedAssets)) {
  for (const entry of readdirSync(publicFile(directory), { recursive: true })) {
    if (pattern.test(entry)) add(`${directory}/${entry}`);
  }
}
for (let n = 1; n <= 15; n += 1) {
  const no = String(n).padStart(2, "0");
  sameArtwork(`/dream-chapter-poster-${no}.jpeg`, `/dream-chapter-poster-thumb-${no}.jpeg`);
}
for (const source of [...referenced]) {
  if (/^\/episodes\/\d{2}\/still-\d{2}-thumb\.webp$/.test(source))
    sameArtwork(source.replace("-thumb.webp", ".webp"), source);
}

const directories = new Map();
function siblings(source) {
  const directory = posix.dirname(source);
  if (!directories.has(directory)) {
    directories.set(
      directory,
      readdirSync(publicFile(directory)).map((name) => posix.join(directory, name)),
    );
  }
  return directories.get(directory);
}

function stem(source) {
  return source.replace(extension, "");
}

function renditionStem(source) {
  return stem(source)
    .replace(/-(?:[1-9]\d{2}|[1-3]\d{3}|40\d{2})$/, "")
    .replace(/-(?:delivery|tile|original)$/, "");
}

// Only expand responsive candidates of an identified artwork. Width steps
// with no unsuffixed file belong to the explicit template families above.
for (const source of [...referenced]) {
  if (source.startsWith("/gallery/")) continue;
  if (stem(source) !== renditionStem(source)) continue;
  for (const candidate of siblings(source)) {
    if (renditionStem(candidate) === stem(source)) add(candidate);
  }
}

function identityStem(source) {
  const reduced = renditionStem(source);
  const template = Object.entries(templatedAssets).some(
    ([directory, pattern]) =>
      source.startsWith(directory + "/") && pattern.test(source.slice(directory.length + 1)),
  );
  if (
    template ||
    siblings(source).some((candidate) => isPublishedFile(candidate) && stem(candidate) === reduced)
  )
    return reduced;
  return stem(source);
}

// Gallery IDs identify catalogue records, including community uploads, and
// must be minted for new works. Existing EP06 pilot IDs stay addressable.
// Generic artwork uses its authoritative source's bytes. Route-declared
// renditions follow their source and must be rebuilt when the art changes.
const primarySources = new Map();
const authoredMasters = new Set([
  ...Object.values(FAR_FROM_SAGA_ARTWORK).map(({ src }) => src.split("?")[0]),
  FAR_FROM_SAGA_ULTRA_BASE.src,
  ...Object.keys(FAR_FROM_ULTRA_ART).map((key) => farFromUltraSrc(key, 1024)),
  ...Object.values(ILLUSIONCULUM_ARTWORK).map(({ src }) => src),
  ILLUSIONCULUM_HERO.src,
  ...ILLUSIONCULUM_FORM_ORDER.map((form) => illusionculumCutout(form)),
  ...Object.values(META_UNITAS_ARTWORK).map(({ src }) => src),
]);
const masterFormats = [".png", ".jpeg", ".jpg", ".webp", ".avif", ".gif"];
const widthOf = (path) => Number(stem(path).match(/-([1-9]\d{2,3})$/)?.[1] ?? 0);
const sourceOrder = (path) => [
  authoredMasters.has(path) ? 0 : 1,
  stem(path) === identityStem(path) ? 0 : 1,
  explicitSources.has(path) ? 0 : 1,
  -widthOf(path),
  sourceReferences.has(path) ? 0 : 1,
  masterFormats.indexOf(posix.extname(path)),
];

function choosePrimary(target, candidate) {
  const primary = primarySources.get(target);
  if (!primary) {
    primarySources.set(target, candidate);
    return;
  }
  const previousOrder = sourceOrder(primary);
  const candidateOrder = sourceOrder(candidate);
  const difference = candidateOrder.findIndex((value, index) => value !== previousOrder[index]);
  if (difference !== -1 && candidateOrder[difference] < previousOrder[difference])
    primarySources.set(target, candidate);
}

const digests = new Map();
function digestFor(path) {
  let digest = digests.get(path);
  if (!digest) {
    digest = createHash("sha256")
      .update(readFileSync(publicFile(path)))
      .digest("hex");
    digests.set(path, digest);
  }
  return digest;
}

const targets = new Map(explicitTargets);
const hashes = new Map(galleryHashes);
const exactAliases = new Map();

function targetPriority(target) {
  if (!target.startsWith("image:asset-")) return 0;
  return /^image:asset-(?:archive-media|record-art)--/.test(target) ? 2 : 1;
}

function canonicalTarget(target) {
  while (exactAliases.has(target)) target = exactAliases.get(target);
  return target;
}

for (const source of [...referenced].sort()) {
  if (targets.has(source)) continue;
  const episode = discussionEpisodeImage(source);
  if (episode) {
    targets.set(source, episode.target);
    hashes.set(digestFor(source), episode.target);
  }
}
for (const source of [...referenced].sort()) {
  if (aliases.has(source) || targets.has(source)) continue;
  const target = `image:asset-${identityStem(source).slice(1).replaceAll("/", "--")}`;
  choosePrimary(target, source);
  targets.set(source, target);
}
// Match primary bytes to other art, so a stale downscaled variant cannot
// keep a replaced master attached to the old artwork's thread.
for (const [target, source] of primarySources) {
  const digest = digestFor(source);
  const seen = hashes.get(digest);
  if (seen) {
    const current = canonicalTarget(target);
    const previous = canonicalTarget(seen);
    if (current !== previous) {
      const currentPriority = targetPriority(current);
      const previousPriority = targetPriority(previous);
      if (previousPriority > currentPriority) exactAliases.set(previous, current);
      else if (currentPriority > 0) exactAliases.set(current, previous);
    }
  } else {
    hashes.set(digest, target);
  }
}
for (const [source, target] of targets) targets.set(source, canonicalTarget(target));
function resolve(source, visited = new Set()) {
  const target = targets.get(source);
  if (target) return target;
  if (visited.has(source)) throw new Error(`Discussion artwork alias cycle at ${source}`);
  visited.add(source);
  const canonical = aliases.get(source);
  if (!canonical) return null;
  const found = resolve(canonical, visited);
  if (found) targets.set(source, found);
  return found;
}
for (const source of aliases.keys()) resolve(source);

mergeConfirmedReprints(targets, primarySources, confirmedDiscussionReprints, digestFor);

// Size-only legacy families without an unsuffixed or declared master use
// their largest published rendition. Keep a stable declared source when
// adding sizes above that master. A master re-encode starts a new revision;
// verified cross-page copies with changed bytes need a fresh visual review.
revisionArtworkTargets(targets, primarySources, digestFor);

const rows = [...targets]
  .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0))
  .map(([source, target]) => `  ${JSON.stringify(source)}: ${JSON.stringify(target)},`)
  .join("\n");
const contents =
  "// Generated by scripts/build-discussion-image-assets.mjs.\n" +
  'import type { DiscussionTarget } from "./contract.ts";\n\n' +
  `const paths: Record<string, DiscussionTarget> = {\n${rows}\n};\n\nexport default paths;\n`;
if (process.argv.includes("--check")) {
  if (readFileSync(output, "utf8") !== contents)
    throw new Error("Discussion image registry is outdated");
} else {
  writeFileSync(output, contents);
}
console.log(
  `Discussion registry: ${targets.size} image paths, ${new Set(targets.values()).size} targets`,
);
