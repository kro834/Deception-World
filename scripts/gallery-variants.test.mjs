import assert from "node:assert/strict";
import test from "node:test";
import sharp from "sharp";
import { galleryPosts } from "../src/lib/gallery.server.ts";
import {
  encodeGalleryVariants,
  galleryVariantWidths,
  galleryVariantPath,
} from "../src/lib/gallery-variants.server.ts";
import { backfillGalleryVariants } from "./backfill-gallery-variants.mjs";

test("responsive candidates describe the actual upright WebP raster, preserve alpha, and bound tall images", async () => {
  const source = await sharp({
    create: {
      width: 600,
      height: 1000,
      channels: 4,
      background: { r: 19, g: 79, b: 157, alpha: 0.43 },
    },
  })
    .withMetadata({ orientation: 6 })
    .png()
    .toBuffer();
  const before = Buffer.from(source);
  const result = await encodeGalleryVariants(source, 1000, 600);
  assert.deepEqual(
    result.map((v) => v.width),
    [288, 480, 900, 1000],
  );
  for (const { width, bytes } of result) {
    const raster = sharp(bytes);
    const metadata = await raster.metadata();
    assert.equal(metadata.width, width);
    assert.equal(metadata.height, Math.round(width * 0.6));
    assert.equal(metadata.format, "webp");
    const pixel = await raster.extract({ left: 0, top: 0, width: 1, height: 1 }).raw().toBuffer();
    for (const [i, expected] of [19, 79, 157, 110].entries())
      assert.ok(Math.abs(pixel[i] - expected) <= 5);
  }
  assert.deepEqual(source, before);
  assert.deepEqual(galleryVariantWidths(450, 9000), [120]);
  assert.deepEqual(galleryVariantWidths(3000, 1800), [288, 480, 900, 1200, 1800]);
});

function localGallery(rows, objects) {
  const uploads = [],
    downloads = [];
  const bucket = {
    async createSignedUrls(paths) {
      return {
        data: paths.map((path) =>
          objects.has(path)
            ? { path, signedUrl: `https://example.invalid/${path}?token=local` }
            : { path, error: "missing", signedUrl: null },
        ),
      };
    },
    async upload(path, bytes, options) {
      assert.equal(options.upsert, false);
      assert.equal(objects.has(path), false);
      uploads.push(path);
      objects.set(path, bytes);
      return { error: null };
    },
    async download(path) {
      downloads.push(path);
      return { data: new Blob([objects.get(path)]) };
    },
  };
  const query = {
    select() {
      return this;
    },
    eq() {
      return this;
    },
    gt() {
      return this;
    },
    order() {
      return this;
    },
    limit() {
      return Promise.resolve({ data: rows });
    },
  };
  return { client: { storage: { from: () => bucket }, from: () => query }, uploads, downloads };
}

test("a dry run and repeat backfill leave the stored original and existing variants intact, including restorable posts", async () => {
  const source = await sharp({
    create: { width: 600, height: 400, channels: 3, background: "seagreen" },
  })
    .png()
    .toBuffer();
  const original = "legacy-variant-unit.png";
  const row = {
    sequence: 1,
    object_path: original,
    width: 600,
    height: 400,
    deleted_at: "2026-01-01",
  };
  const objects = new Map([[original, source]]);
  const first = galleryVariantPath(original, 288);
  objects.set(first, Buffer.from("existing immutable variant"));
  const { client, uploads, downloads } = localGallery([row], objects);
  const run = (apply) => backfillGalleryVariants(client, { after: 0, limit: 25, apply });
  assert.equal((await run(false)).pending, 1);
  assert.deepEqual(downloads, []);
  assert.deepEqual(uploads, []);
  const result = await run(true);
  assert.deepEqual(result.failedSequences, []);
  assert.equal(result.processed, 1);
  assert.deepEqual(
    uploads,
    [480, 600].map((w) => galleryVariantPath(original, w)),
  );
  assert.deepEqual(objects.get(original), source);
  assert.equal(objects.get(first).toString(), "existing immutable variant");
  assert.equal((await run(true)).complete, 1);
  assert.equal(downloads.length, 1);
});

test("missing or failed optional signatures keep originals available; present candidates remain selectable", async () => {
  const original = "optional-signature.png";
  const row = { object_path: original, width: 1200, height: 800 };
  const objects = new Map([
    [original, 1],
    [galleryVariantPath(original, 480), 1],
  ]);
  const { client } = localGallery([], objects);
  const [post] = await galleryPosts(client, [row], null);
  assert.deepEqual(
    post.variants.map((v) => v.width),
    [480],
  );
  assert.ok(post.url.includes(original));
  const failing = {
    storage: {
      from: () => ({
        createSignedUrls: async (paths) => {
          if (paths.some((path) => path.startsWith("delivery-v1/")))
            throw Error("signing unavailable");
          return { data: paths.map((path) => ({ path, signedUrl: "signed-original" })) };
        },
      }),
    },
  };
  const [fallback] = await galleryPosts(
    failing,
    [{ ...row, object_path: "optional-outage.png" }],
    null,
  );
  assert.deepEqual(fallback.variants, []);
  assert.equal(fallback.url, "signed-original");
});

test("Vercel finishes the post response while a private derivative upload is still in progress", async (t) => {
  const { prepareGalleryPostVariants } = await import("../src/lib/gallery.server.ts");
  const previous = process.env.VERCEL;
  process.env.VERCEL = "1";
  const key = Symbol.for("@vercel/request-context");
  const priorContext = globalThis[key];
  let background;
  globalThis[key] = {
    get: () => ({
      waitUntil: (promise) => {
        background = promise;
      },
    }),
  };
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  t.after(() => {
    release();
    if (previous === undefined) delete process.env.VERCEL;
    else process.env.VERCEL = previous;
    if (priorContext === undefined) delete globalThis[key];
    else globalThis[key] = priorContext;
  });
  const bytes = await sharp({ create: { width: 10, height: 10, channels: 3, background: "navy" } })
    .png()
    .toBuffer();
  let complete = false;
  const client = {
    storage: {
      from: () => ({
        upload: async () => {
          await gate;
          complete = true;
          return { error: null };
        },
      }),
    },
  };
  await prepareGalleryPostVariants(
    client,
    { object_path: "background.png", width: 10, height: 10 },
    bytes,
  );
  assert.ok(background instanceof Promise);
  assert.equal(complete, false);
  release();
  await background;
  assert.equal(complete, true);
});
