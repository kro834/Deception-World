import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { EPISODE_ROUTE_META } from "../src/lib/episode-route-meta.ts";
import { DISCUSSION_EPISODE_TARGET } from "../src/lib/discussion/contract.ts";
import {
  discussionCommunityPostId,
  discussionGalleryTarget,
  discussionImageTarget,
  discussionPageTarget,
  isRegisteredDiscussionTarget,
} from "../src/lib/discussion/registry.ts";
import { confirmedDiscussionReprints } from "./discussion-image-reprints.mjs";
import { mergeConfirmedReprints, revisionArtworkTargets } from "./discussion-image-revisions.mjs";

const repository = new URL("../", import.meta.url);
const read = (path) => readFileSync(new URL(path, repository), "utf8");
const artworkBytes = (path) => readFileSync(new URL(`public${path}`, repository));
const digest = (bytes) => createHash("sha256").update(bytes).digest("hex");
const revision = (path) => digest(artworkBytes(path)).slice(0, 32);

test("public routes have stable discussion identities and excluded routes are rejected", async () => {
  const routes = readdirSync(new URL("src/routes/", repository), { recursive: true });
  const publicRouteFiles = routes.filter(
    (file) => file.endsWith(".tsx") && !file.startsWith("api/") && file !== "__root.tsx",
  );
  for (const routeFile of publicRouteFiles) {
    const path = read(`src/routes/${routeFile}`).match(/createFileRoute\("([^"]+)"\)/)?.[1];
    assert.ok(path, routeFile);
    if (path === "/login" || path === "/staff-registration") {
      assert.equal(discussionPageTarget(path), null);
      assert.equal(await isRegisteredDiscussionTarget(`page:${path.slice(1)}`), false);
    }
    else if (!path.includes("$")) assert.ok(discussionPageTarget(path), path);
  }

  const episodes = read("src/components/world/episode-pages-data.ts").matchAll(/no: "(\d{2})"/g);
  for (const [, no] of episodes) {
    assert.equal(discussionPageTarget(`/world/ep/${no}`), `page:world-ep-${no}`);
  }
  const riderMeta = read("src/lib/world-head.ts")
    .split("export const RIDER_ROUTE_META = {")[1]
    .split("} as const;")[0];
  for (const [, rider] of riderMeta.matchAll(/^[ ]{2}"?([a-z-]+)"?: \{/gm)) {
    assert.equal(discussionPageTarget(`/riders/${rider}`), `page:riders-${rider}`);
  }

  assert.equal(discussionPageTarget("/world/ep/06/?size=2#story"), DISCUSSION_EPISODE_TARGET);
  assert.equal(discussionPageTarget("/riders/%73aga"), "page:riders-saga");
  assert.equal(discussionPageTarget("/riders"), "page:world");
  assert.equal(discussionPageTarget("/teloboros-saga"), "page:rexonance-saga-s-quasar");
  for (const path of [
    "",
    "//world",
    "/404",
    "/world/ep/99",
    "/world%2Fep/06",
    "/managers/unknown",
    "/characters/ciel",
    "/dogs-archive",
    "/api/discussion",
    "/login?returnTo=%2Fworld",
    "/oauth/callback",
  ]) {
    assert.equal(discussionPageTarget(path), null, path);
  }
  for (const { no } of EPISODE_ROUTE_META) {
    assert.equal(discussionPageTarget(`/world/ep/${no}`), `page:world-ep-${no}`);
    assert.equal(await isRegisteredDiscussionTarget(`page:world-ep-${no}`), true);
  }
  assert.equal(await isRegisteredDiscussionTarget("page:world-ep-99"), false);
});

test("responsive variants, episode scenes, catalog reprints and embedded art keep one identity", async () => {
  const groups = [
    [
      "image:ep06-cover",
      "/episode-06-rexonance.webp",
      "/episode-06-rexonance-600.webp",
      "/episodes/06/still-04.webp",
      "/episodes/06/still-04-thumb.webp",
    ],
    [
      "image:gallery-g68",
      "/gallery/g68-288.webp",
      "/gallery/g68-1792.webp",
      "/gallery/detail/g68/448-336.webp",
    ],
    [
      "image:gallery-g40",
      "/episode-02-legends.jpeg",
      "/episode-02-legends-delivery-900.webp",
      "/gallery/g40-480.webp",
      "/episodes/02/still-01-thumb.webp",
    ],
    [
      "image:gallery-g111",
      "/dream-chapter-poster-05.jpeg",
      "/dream-chapter-poster-thumb-05.jpeg",
      "/gallery/g111-900.webp",
      "/work-posters/dream-1-112.webp",
    ],
    [
      `image:asset-illusionculum-saga-20261023--hero-${revision("/illusionculum-saga-20261023/standard-1280.webp")}`,
      "/archive-media/saga-439c915799033613.webp",
      "/illusionculum-saga-20261023/standard-640.webp",
      "/illusionculum-saga-20261023/standard-1280.webp",
    ],
    [
      `image:asset-dream-chapter-lord-chaos-spec-${revision("/dream-chapter-lord-chaos-spec.jpeg")}`,
      "/dream-chapter-lord-chaos-spec.jpeg",
      "/dream-chapter-lord-chaos-spec-delivery.webp",
    ],
    [
      `image:asset-rider-far-from-saga-max-${revision("/rider-far-from-saga-max.webp")}`,
      "/rider-far-from-saga-max-delivery-640.webp",
      "/rider-far-from-saga-max.webp",
      "/far-from-saga-20261022/max-640.webp",
    ],
  ];
  for (const [target, ...sources] of groups) {
    assert.equal(await isRegisteredDiscussionTarget(target), true, target);
    for (const source of sources) {
      assert.equal(await discussionImageTarget(source), target, source);
    }
  }
  const origin = "https://deception-world.example";
  assert.equal(
    await discussionImageTarget(origin + "/episodes/06/%73till-04.webp?v=2#detail", origin),
    "image:ep06-cover",
  );
  assert.notEqual(
    await discussionImageTarget("/episodes/06/still-01.webp"),
    await discussionImageTarget("/episodes/06/still-02.webp"),
  );
  assert.notEqual(
    await discussionImageTarget("/dream-chapter-lord-chaos-spec.jpeg"),
    await discussionImageTarget("/dream-chapter-lord-chaos.jpeg"),
  );
  assert.equal(
    await discussionImageTarget("/manager-lejas-portrait-thumb-480.webp"),
    await discussionImageTarget("/manager-lejas-portrait.jpeg"),
  );
  assert.notEqual(
    await discussionImageTarget("/manager-lejas.jpeg"),
    await discussionImageTarget("/manager-lejas-portrait.jpeg"),
  );
  assert.equal(
    await discussionImageTarget("/archive-media/thumbs/realm-royal.webp"),
    await discussionImageTarget("/rider-realm-royal.webp"),
  );
  assert.notEqual(
    await discussionImageTarget("/archive-media/thumbs/realm-royal.webp"),
    await discussionImageTarget("/realm-royal-selected-20261007.webp"),
  );
});

test("replacing artwork at the same source revises its thread while renditions share it", () => {
  const primary = "/dream-chapter-lord-chaos-spec.jpeg";
  const rendition = "/dream-chapter-lord-chaos-spec-delivery.webp";
  const newRendition = "/dream-chapter-lord-chaos-spec-delivery-320.webp";
  const family = "image:asset-dream-chapter-lord-chaos-spec";
  const primarySources = new Map([[family, primary]]);
  const images = new Map([
    [primary, artworkBytes(primary)],
    [rendition, artworkBytes(rendition)],
  ]);
  function register() {
    const targets = new Map([...images.keys()].map((path) => [path, family]));
    targets.set("/gallery/g68-900.webp", "image:gallery-g68");
    targets.set("/episodes/06/still-04.webp", "image:ep06-cover");
    revisionArtworkTargets(targets, primarySources, (path) => digest(images.get(path)));
    return targets;
  }

  const initial = register();
  assert.equal(initial.get(primary), initial.get(rendition));
  images.set(newRendition, images.get(rendition));
  assert.equal(register().get(newRendition), initial.get(primary));

  images.set(primary, artworkBytes("/dream-chapter-lord-chaos.jpeg"));
  images.set(rendition, artworkBytes("/dream-chapter-lord-chaos-delivery.webp"));
  images.set(newRendition, images.get(rendition));
  const replacement = register();
  assert.notEqual(replacement.get(primary), initial.get(primary));
  assert.equal(replacement.get(primary), replacement.get(rendition));
  assert.equal(replacement.get(primary), replacement.get(newRendition));
  assert.equal(replacement.get("/gallery/g68-900.webp"), initial.get("/gallery/g68-900.webp"));
  assert.equal(
    replacement.get("/episodes/06/still-04.webp"),
    initial.get("/episodes/06/still-04.webp"),
  );
});

test("a replaced reprint leaves the old gallery work's discussion", () => {
  const original = "/gallery/g111-900.webp";
  const copy = "/dream-chapter-poster-05.jpeg";
  const rendition = "/dream-chapter-poster-05-delivery.webp";
  const gallery = "image:gallery-g111";
  const family = "image:asset-dream-chapter-poster-05";
  const reprint = confirmedDiscussionReprints.find(([primary]) => primary[0] === original);
  assert.ok(reprint);
  function register(copyBytes) {
    const targets = new Map([
      [original, gallery],
      [copy, family],
      [rendition, family],
    ]);
    const primary = new Map([[family, copy]]);
    const digestFor = (path) => digest(path === copy ? copyBytes : artworkBytes(path));
    mergeConfirmedReprints(targets, primary, [reprint], digestFor);
    revisionArtworkTargets(targets, primary, digestFor);
    return targets;
  }

  const initial = register(artworkBytes(copy));
  assert.equal(initial.get(copy), gallery);
  assert.equal(initial.get(rendition), gallery);

  const otherArt = artworkBytes("/dream-chapter-poster-04.jpeg");
  const replacement = register(otherArt);
  assert.equal(replacement.get(original), gallery);
  assert.equal(replacement.get(copy), `${family}-${digest(otherArt).slice(0, 32)}`);
  assert.equal(replacement.get(rendition), replacement.get(copy));
});

test("only registered public image paths resolve and UUID syntax grants no public access", async () => {
  const origin = "https://deception-world.example";
  for (const source of [
    "/episode-06-deus.webp",
    "/gallery/g999-480.webp",
    "/not-an-image.webp",
    "/manager-lejas-face.jpeg",
    "/rider-far-from-saga-max-delivery-1086.webp",
    "/episodes/06/still-04%2Ewebp%GG",
    "/%2Fgallery/g68-1792.webp",
    "/gallery%2Fg68-1792.webp",
    "/api/gallery/demo.webp",
    "https://other.example/gallery/g68-1792.webp",
    "//deception-world.example/gallery/g68-1792.webp",
    "data:image/png;base64,deadbeef",
  ]) {
    assert.equal(await discussionImageTarget(source, origin), null, source);
  }
  assert.equal(discussionGalleryTarget("g97"), discussionGalleryTarget("g62"));
  assert.equal(discussionGalleryTarget("g106"), discussionGalleryTarget("g56"));
  assert.equal(discussionGalleryTarget("g999"), null);
  assert.equal(await isRegisteredDiscussionTarget("image:gallery-g97"), false);
  assert.equal(
    await isRegisteredDiscussionTarget("image:asset-dream-chapter-lord-chaos-spec"),
    false,
  );
  const id = "u-dda0ece5-64d6-4d4e-aa52-862cfc991788";
  assert.equal(discussionGalleryTarget(id.slice(2)), null);
  const target = discussionGalleryTarget(id.toUpperCase());
  assert.equal(target, `image:gallery-${id}`);
  assert.equal(discussionCommunityPostId(target), id);
  assert.equal(await isRegisteredDiscussionTarget(target), false);
});

test("the checked-in image register matches the published source inventory", () => {
  execFileSync(process.execPath, ["scripts/build-discussion-image-assets.mjs", "--check"], {
    cwd: fileURLToPath(repository),
    stdio: "pipe",
  });
});
