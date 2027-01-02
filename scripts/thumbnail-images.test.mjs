import assert from "node:assert/strict";
import { readFileSync, statSync } from "node:fs";
import test from "node:test";
import sharp from "sharp";
import discussionAssets from "../src/lib/discussion/image-assets.generated.ts";
import { EPISODE_TEASER_PRINTS, episodeTeaserThumbnail } from "../src/lib/episode-teaser-images.ts";
import {
  EPISODE_THUMBNAILS,
  MANAGER_THUMBNAILS,
  ZEUS_BUTTON_IMAGES,
  ZEUS_BUTTON_SIZES,
  CIEL_BUTTON_IMAGE,
  CIEL_BUTTON_SIZES,
  briefStageArt,
  episodeHeroImage,
  episodeThumbnail,
  managerThumbnail,
} from "../src/lib/thumbnail-images.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const file = (path) => new URL(`../public${path}`, import.meta.url);

test("each published teaser portrait has one small tab print under the same discussion target", async () => {
  const pages = read("src/components/world/episode-pages-data.ts");
  const cast = [...pages.matchAll(/^ {4}cast: \[([\s\S]*?)^ {4}\],/gm)].slice(1);
  const sources = new Set(cast.flatMap(([, section]) =>
    [...section.matchAll(/src: "(\/[^"]+)"/g)].map(([, src]) => src),
  ));
  assert.equal(sources.size, 15);
  assert.equal(new Set(EPISODE_TEASER_PRINTS.values()).size, EPISODE_TEASER_PRINTS.size);
  for (const source of EPISODE_TEASER_PRINTS.keys()) assert.ok(sources.has(source), source);
  for (const source of sources) {
    const tab = episodeTeaserThumbnail(source);
    assert.ok(tab && tab !== source, source);
    assert.ok(discussionAssets[source], source);
    assert.equal(discussionAssets[tab], discussionAssets[source], tab);
    const [master, print] = await Promise.all([source, tab].map((path) =>
      sharp(readFileSync(file(path))).metadata(),
    ));
    assert.ok(Math.min(print.width, print.height) >= 94 * 3, tab);
    assert.ok(statSync(file(tab)).size < statSync(file(source)).size, tab);
    if (EPISODE_TEASER_PRINTS.has(source)) {
      assert.equal(print.width, 288);
      assert.equal(print.height, Math.round(master.height * print.width / master.width), tab);
      assert.deepEqual(print.icc, master.icc, tab);
      for (const field of ["exif", "xmp", "iptc", "tifftagPhotoshop"]) assert.equal(print[field], undefined);
    }
  }
  assert.equal(episodeTeaserThumbnail("/episode-07-ragnarok.webp"), undefined);
  assert.equal(episodeTeaserThumbnail("/unpublished.jpeg"), undefined);
});

// Width of a WebP (lossy VP8, lossless VP8L or extended VP8X).
function webpWidth(bytes) {
  assert.equal(bytes.subarray(0, 4).toString("ascii"), "RIFF");
  assert.equal(bytes.subarray(8, 12).toString("ascii"), "WEBP");
  const chunk = bytes.subarray(12, 16).toString("ascii");
  if (chunk === "VP8 ") return bytes.readUInt16LE(26) & 0x3fff;
  if (chunk === "VP8L") return 1 + (((bytes[22] & 0x3f) << 8) | bytes[21]);
  if (chunk === "VP8X") return 1 + bytes.readUIntLE(24, 3);
  throw new Error(`unknown WebP chunk ${chunk}`);
}

test("every candidate is a WebP of the width its descriptor states, smaller than the next", () => {
  const sets = [
    ...Object.values(EPISODE_THUMBNAILS),
    ...Object.values(MANAGER_THUMBNAILS),
    ...Object.values(ZEUS_BUTTON_IMAGES),
    CIEL_BUTTON_IMAGE,
  ];
  for (const set of sets) {
    let previous = 0;
    for (const variant of set.variants) {
      const bytes = readFileSync(file(variant.path));
      assert.equal(webpWidth(bytes), variant.width, variant.path);
      assert.ok(variant.width > previous, `${variant.path} ascending`);
      previous = variant.width;
    }
    const sizes = set.variants.map((variant) => statSync(file(variant.path)).size);
    for (let i = 1; i < sizes.length; i += 1)
      assert.ok(sizes[i - 1] < sizes[i], set.variants[i - 1].path);
    // The largest candidate keeps the resolution the slot loaded before.
    const zeus = set === CIEL_BUTTON_IMAGE || Object.values(ZEUS_BUTTON_IMAGES).includes(set);
    assert.ok(set.variants.at(-1).width >= (zeus ? 360 : 540), set.variants.at(-1).path);
  }
});

const detailedEpisodeCovers = [
  { stem: "/episode-06-rexonance", fullWidth: 1672, hero: "/episodes/06/cover-1344.webp" },
  { stem: "/episode-07-ragnarok", fullWidth: 1536, hero: "/episodes/07/cover-1344.webp" },
];

test("only the episode detail cover gets the intermediate mobile width", () => {
  const episodePage = read("src/components/world/episode-page.tsx");
  assert.match(
    episodePage,
    /className="ep-hero-art"[\s\S]*?src=\{page\.key\.src\}\s*\{\.\.\.episodeHeroImage\(page\.key\.src\)\}/,
  );
  assert.match(episodePage, /className="ep-neighbour-art"[\s\S]*?episodeThumbnail\(page\.key\.src\)/);

  for (const { stem, fullWidth, hero } of detailedEpisodeCovers) {
    const source = `${stem}.webp`;
    const small = `${stem}-600.webp 600w, ${stem}-900.webp 900w`;
    const full = `${source} ${fullWidth}w`;
    assert.equal(episodeThumbnail(source).srcSet, `${small}, ${full}`);
    assert.equal(briefStageArt(source, 1.5).srcSet, `${small}, ${full}`);
    assert.equal(episodeHeroImage(source).srcSet, episodeThumbnail(source, "hero").srcSet);
    assert.equal(episodeThumbnail(source, "hero").srcSet, `${small}, ${hero} 1344w, ${full}`);
  }
});

test("the episode detail cover candidates keep their original artwork discussion targets", () => {
  for (const { stem, hero } of detailedEpisodeCovers) {
    const source = `${stem}.webp`;
    const target = discussionAssets[source];
    assert.ok(target, source);
    assert.equal(discussionAssets[hero], target);
  }
  assert.equal(discussionAssets["/episode-06-rexonance.webp"], "image:ep06-cover");
});

test("the intermediate episode covers retain the source aspect ratio and colour profile", async () => {
  for (const { stem, hero } of detailedEpisodeCovers) {
    const [source, delivery] = await Promise.all([
      sharp(readFileSync(file(`${stem}.webp`))).metadata(),
      sharp(readFileSync(file(hero))).metadata(),
    ]);
    assert.equal(delivery.width, 1344, stem);
    assert.equal(delivery.height, Math.round((source.height * delivery.width) / source.width), stem);
    assert.equal(delivery.space, source.space, stem);
    assert.deepEqual(delivery.icc, source.icc, stem);
    for (const field of ["exif", "xmp", "iptc", "tifftagPhotoshop"])
      assert.equal(delivery[field], undefined, `${stem} ${field}`);
  }
});

test("episode and manager cards and the Zeus button use the right-sized sets", () => {
  const worldHome = read("src/components/world/world-home.tsx");
  assert.match(worldHome, /src=\{ep\.src\}\s*\{\.\.\.episodeThumbnail\(ep\.src\)\}/);
  for (const name of Object.keys(MANAGER_THUMBNAILS)) {
    assert.match(
      worldHome,
      new RegExp(
        `src="/manager-${name}-thumb\\.jpeg"\\s*\\{\\.\\.\\.managerThumbnail\\("${name}"\\)\\}`,
      ),
    );
  }
  assert.deepEqual(Object.keys(EPISODE_THUMBNAILS).sort(), [
    "/episode-01-hide-and-seek.jpeg",
    "/episode-02-legends.jpeg",
    "/episode-03-deception-world.jpeg",
    "/episode-04-kill.jpeg",
    // 2026-11-28: owner supplied EP5's and EP6's (REXONANCE) thumbnails.
    "/episode-05-arrival.webp",
    "/episode-05-farce.jpeg",
    "/episode-06-rexonance.webp",
    "/episode-07-ragnarok.webp",
    "/manager-rex-loi.webp",
  ]);
  const episode = episodeThumbnail("/episode-01-hide-and-seek.jpeg");
  assert.equal(
    episode.srcSet,
    "/episode-01-hide-and-seek-delivery-600.webp 600w, /episode-01-hide-and-seek-delivery-900.webp 900w, /episode-01-hide-and-seek-delivery.webp 1086w",
  );
  assert.match(episode.sizes, /^\(max-width: 560px\) calc\(100vw - 84px\),/);
  assert.deepEqual(episodeThumbnail("/unknown.jpeg"), {});
  // The six round pictures and 05's icons share a selection. The three
  // present in 04 keep the larger portrait allowance too.
  assert.equal(
    managerThumbnail("zeus").sizes,
    "(max-width: 560px) and (hover: none) calc(43vw - 17px), (max-width: 560px) calc(48vw - 20px), (hover: none) 196px, 228px",
  );
  for (const key of ["opus", "lejas-portrait"]) {
    assert.equal(
      managerThumbnail(key).sizes,
      "(max-width: 560px) and (hover: none) calc(35vw - 12px), (max-width: 560px) calc(38vw - 20px), (hover: none) 160px, 180px",
    );
  }
  assert.equal(
    managerThumbnail("opus").srcSet,
    "/manager-opus-240.webp 240w, /manager-opus-thumb-480.webp 480w, /manager-opus-thumb.webp 640w",
  );
  assert.ok(discussionAssets["/manager-opus-thumb.jpeg"]);
  assert.equal(
    discussionAssets["/manager-opus-240.webp"],
    discussionAssets["/manager-opus-thumb.jpeg"],
  );
  for (const [key, tablet] of Object.entries({
    "rex-loi": "calc(31.1vw - 6px)",
    shuza: "calc(32.7vw - 6px)",
    reemu: "calc(28vw - 5px)",
  })) {
    assert.equal(
      managerThumbnail(key).sizes,
      `(max-width: 559px) min(246px, calc(82vw - 40px)), (max-width: 699px) and (orientation: portrait) 35vw, (max-width: 860px) max(190px, ${tablet}), (max-width: 899px) 26vw, clamp(180px, calc(19.5vw - 14px), 246px)`,
      key,
    );
    const { variants } = MANAGER_THUMBNAILS[key];
    const pick = (css, dpr) => variants.find((v) => v.width >= css * dpr) ?? variants.at(-1);
    const phone = (w) => Math.min(246, 0.82 * w - 40);
    const desktop = (w) => Math.max(180, Math.min(246, 0.195 * w - 14));
    assert.equal(pick(phone(320), 2).width, 480, key);
    assert.equal(pick(phone(390), 1).width, 480, key);
    assert.equal(pick(phone(390), 2), variants.at(-1), key);
    assert.equal(pick(phone(430), 3), variants.at(-1), key);
    assert.equal(pick(desktop(1280), 2).width, 480, key);
    assert.equal(pick(desktop(1440), 2), variants.at(-1), key);
  }
  // Zeus keeps the full 960px candidate drawn from the 1424px source.
  assert.match(
    managerThumbnail("zeus").srcSet,
    /\/manager-zeus-thumb\.webp 640w, \/manager-zeus-thumb-960\.webp 960w$/,
  );

  const zeus = read("src/components/zeus-button.tsx");
  assert.match(
    zeus,
    /src="\/ciel-button-20261018-360\.webp"\s*srcSet=\{CIEL_BUTTON_SRCSET\}\s*sizes=\{CIEL_BUTTON_SIZES\}/,
  );
  assert.match(
    zeus,
    /src="\/ciel-button-20261018-360\.webp"\s*srcSet=\{CIEL_BUTTON_SRCSET\}\s*sizes=\{CIEL_BUTTON_SIZES\}/,
  );
  // The preload names the same candidates, so one file is fetched once.
  assert.match(
    read("src/routes/__root.tsx"),
    /href: "\/ciel-button-20261018-360\.webp",\s*imageSrcSet: CIEL_BUTTON_SRCSET,\s*imageSizes: CIEL_BUTTON_SIZES,/,
  );
  assert.equal(ZEUS_BUTTON_SIZES, "(max-width: 560px) 48px, 80px");
  assert.equal(CIEL_BUTTON_SIZES, ZEUS_BUTTON_SIZES);
  assert.doesNotMatch(zeus, /src="\/zeus-button(?:-return)?-360\.webp"/);
});
