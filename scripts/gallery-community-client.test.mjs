import assert from "node:assert/strict";
import test from "node:test";
import {
  claimLegacyGalleryPosts,
  communityPostToArtwork,
  COMMUNITY_GALLERY_TITLE_LIMIT,
  createGalleryAuthClient,
  deleteCommunityGalleryImage,
  galleryNumberFor,
  GalleryPostUnconfirmedError,
  GalleryRequestError,
  isCommunityGalleryId,
  mergeCommunityGalleryTitles,
  normalizeCommunityGalleryCollection,
  postCommunityGalleryImage,
  prepareCommunityUpload,
  readCommunityGallery,
  readCommunityImageDimensions,
  readLegacyGalleryToken,
  restoreCommunityGalleryImage,
  subscribeGallerySession,
  updateCommunityGalleryTitle,
  validateCommunityImageDimensions,
  validateCommunityImageFile,
  validateCommunityStillImage,
} from "../src/components/gallery/gallery-community-client.ts";
import {
  filterGalleryArtworks,
  GALLERY_FAVORITES_KEY,
  readGalleryFavorites,
  toggleGalleryFavorite,
} from "../src/components/gallery/gallery-discovery.ts";

const id = "u-12345678-1234-4123-8123-123456789abc";
const secondId = "u-22345678-1234-4123-8123-123456789abc";
const post = {
  id,
  sequence: 1,
  width: 200,
  height: 300,
  url: "https://images.example/gallery/image.webp",
  createdAt: "2026-10-06T00:00:00Z",
  canDelete: true,
};

function png(width = 640, height = 480) {
  const bytes = new Uint8Array(24);
  bytes.set([137, 80, 78, 71, 13, 10, 26, 10]);
  bytes.set([73, 72, 68, 82], 12);
  const view = new DataView(bytes.buffer);
  view.setUint32(16, width);
  view.setUint32(20, height);
  return bytes;
}

test("input limits accept supported raster formats through 19 MiB and reject larger originals", () => {
  const limit = 19 * 1024 * 1024;
  for (const type of ["image/jpeg", "image/png", "image/webp"])
    validateCommunityImageFile({ type, size: limit });
  for (const type of ["image/svg+xml", "image/gif", "text/html", ""])
    assert.throws(() => validateCommunityImageFile({ type, size: 100 }), /JPEG/);
  assert.throws(() => validateCommunityImageFile({ type: "image/png", size: 0 }), /空/);
  assert.throws(() => validateCommunityImageFile({ type: "image/png", size: limit + 1 }), /19MB/);
  validateCommunityImageDimensions(8000, 5000);
  assert.throws(() => validateCommunityImageDimensions(8001, 5000), /4,000万/);
  for (const size of [
    [0, 2],
    [-1, 2],
    [1.5, 2],
    [NaN, 2],
    [Infinity, 2],
  ])
    assert.throws(() => validateCommunityImageDimensions(...size));
});

test("raster signatures, dimensions and truncation are checked before browser decoding", () => {
  assert.deepEqual(readCommunityImageDimensions(png(), "image/png"), { width: 640, height: 480 });
  assert.throws(() => readCommunityImageDimensions(png(8001, 5000), "image/png"), /4,000万/);
  assert.throws(() => readCommunityImageDimensions(png(), "image/jpeg"));
  assert.throws(() =>
    readCommunityImageDimensions(
      new TextEncoder().encode("<svg width='100' height='100'/>"),
      "image/png",
    ),
  );
  for (let length = 0; length < 24; length++)
    assert.throws(() => readCommunityImageDimensions(png().slice(0, length), "image/png"));
  for (const marker of [0xc0, 0xc2]) {
    const jpeg = new Uint8Array([
      255,
      216,
      255,
      225,
      0,
      4,
      0,
      0,
      255,
      marker,
      0,
      8,
      8,
      1,
      44,
      0,
      200,
      1,
    ]);
    assert.deepEqual(readCommunityImageDimensions(jpeg, "image/jpeg"), { width: 200, height: 300 });
    assert.throws(() => readCommunityImageDimensions(jpeg.slice(0, 16), "image/jpeg"));
  }
});

test("WebP VP8X, VP8L and VP8 dimensions are validated", () => {
  for (const kind of ["VP8X", "VP8L", "VP8 "]) {
    const payload = kind === "VP8L" ? 5 : 10;
    const bytes = new Uint8Array(20 + payload + (payload % 2));
    const view = new DataView(bytes.buffer);
    bytes.set(new TextEncoder().encode("RIFF"));
    view.setUint32(4, bytes.length - 8, true);
    bytes.set(new TextEncoder().encode("WEBP"), 8);
    bytes.set(new TextEncoder().encode(kind), 12);
    view.setUint32(16, payload, true);
    if (kind === "VP8X") {
      view.setUint32(24, 199, true);
      bytes[27] = 43;
      bytes[28] = 1;
    }
    if (kind === "VP8L") {
      bytes[20] = 0x2f;
      view.setUint32(21, 199 | (299 << 14), true);
    }
    if (kind === "VP8 ") {
      bytes.set([157, 1, 42], 23);
      view.setUint16(26, 200, true);
      view.setUint16(28, 300, true);
    }
    assert.deepEqual(readCommunityImageDimensions(bytes, "image/webp"), {
      width: 200,
      height: 300,
    });
    assert.throws(() => readCommunityImageDimensions(bytes.slice(0, 22), "image/webp"));
  }
});

function animatedPng() {
  const bytes = new Uint8Array(53);
  bytes.set(png());
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  view.setUint32(33, 8);
  bytes.set(new TextEncoder().encode("acTL"), 37);
  view.setUint32(41, 2);
  return bytes;
}

function animatedWebp(kind = "VP8X") {
  const bytes = new Uint8Array(kind === "VP8X" ? 30 : 44);
  const view = new DataView(bytes.buffer);
  bytes.set(new TextEncoder().encode("RIFF"));
  view.setUint32(4, bytes.length - 8, true);
  bytes.set(new TextEncoder().encode("WEBPVP8X"), 8);
  view.setUint32(16, 10, true);
  bytes[20] = kind === "VP8X" ? 0x02 : 0;
  bytes[24] = 199;
  bytes[27] = 43;
  bytes[28] = 1;
  if (kind !== "VP8X") {
    bytes.set(new TextEncoder().encode(kind), 30);
    view.setUint32(34, 6, true);
  }
  return bytes;
}

test("APNG and animated WebP are rejected before upload", async () => {
  assert.throws(() => readCommunityImageDimensions(animatedPng(), "image/png"), /アニメーション/);
  for (const kind of ["VP8X", "ANIM", "ANMF"])
    assert.throws(
      () => readCommunityImageDimensions(animatedWebp(kind), "image/webp"),
      /アニメーション/,
    );
  await assert.rejects(
    prepareCommunityUpload(new File([animatedPng()], "animation.png", { type: "image/png" })),
    /アニメーション/,
  );
});

test("animation chunk names inside compressed pixel data do not produce false positives", () => {
  const bytes = new Uint8Array(61);
  bytes.set(png());
  const view = new DataView(bytes.buffer);
  view.setUint32(8, 13);
  view.setUint32(33, 4);
  bytes.set(new TextEncoder().encode("IDATacTL"), 37);
  bytes.set(new TextEncoder().encode("IEND"), 53);
  assert.doesNotThrow(() => validateCommunityStillImage(bytes, "image/png"));
});

test("browser upload preparation preserves original bytes, MIME and dimensions without image or canvas allocation", async (t) => {
  const calls = { createObjectURL: 0, revokeObjectURL: 0, canvas: 0, image: 0 };
  const originals = new Map();
  for (const [name, value] of Object.entries({
    Image: class {
      constructor() {
        calls.image++;
        throw new Error("Image decoding must not run in the browser upload path");
      }
    },
    document: {
      createElement() {
        calls.canvas++;
        throw new Error("Canvas encoding must not run in the browser upload path");
      },
    },
  })) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
  }
  const createObjectURL = URL.createObjectURL;
  const revokeObjectURL = URL.revokeObjectURL;
  URL.createObjectURL = (...args) => {
    calls.createObjectURL++;
    return createObjectURL.apply(URL, args);
  };
  URL.revokeObjectURL = (...args) => {
    calls.revokeObjectURL++;
    return revokeObjectURL.apply(URL, args);
  };
  t.after(() => {
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
    URL.createObjectURL = createObjectURL;
    URL.revokeObjectURL = revokeObjectURL;
  });

  const source = png(3000, 500);
  const file = new File([source], "original-artwork.png", { type: "image/png" });
  const prepared = await prepareCommunityUpload(file);
  assert.equal(prepared.type, file.type);
  assert.equal(prepared.name, "gallery-upload.png");
  assert.deepEqual(new Uint8Array(await prepared.arrayBuffer()), source);
  assert.deepEqual(
    readCommunityImageDimensions(new Uint8Array(await prepared.arrayBuffer()), prepared.type),
    {
      width: 3000,
      height: 500,
    },
  );
  assert.deepEqual(calls, { createObjectURL: 0, revokeObjectURL: 0, canvas: 0, image: 0 });
});

test("exact 19 MiB upload stays intact while invalid dimensions reject before browser allocation", async (t) => {
  const originals = new Map();
  for (const [name, value] of Object.entries({
    Image: class {
      constructor() {
        throw new Error("unexpected image decode");
      }
    },
    document: {
      createElement() {
        throw new Error("unexpected canvas allocation");
      },
    },
  })) {
    originals.set(name, Object.getOwnPropertyDescriptor(globalThis, name));
    Object.defineProperty(globalThis, name, { value, writable: true, configurable: true });
  }
  t.after(() => {
    for (const [name, descriptor] of originals) {
      if (descriptor) Object.defineProperty(globalThis, name, descriptor);
      else Reflect.deleteProperty(globalThis, name);
    }
  });
  const limit = 19 * 1024 * 1024;
  const payload = new Uint8Array(limit);
  payload.set(png());
  const accepted = await prepareCommunityUpload(
    new File([payload], "limit.png", { type: "image/png" }),
  );
  assert.equal(accepted.size, limit);
  assert.deepEqual(new Uint8Array(await accepted.arrayBuffer()), payload);
  await assert.rejects(
    prepareCommunityUpload(
      new File([new Uint8Array(limit + 1)], "over.png", { type: "image/png" }),
    ),
    /19MB/,
  );
  await assert.rejects(
    prepareCommunityUpload(new File([png(8001, 5000)], "too-big.png", { type: "image/png" })),
    /4,000万/,
  );
});

test("public numbers are unchanged and shared upload numbering survives filtering and title edits", () => {
  assert.equal(isCommunityGalleryId(id), true);
  assert.equal(isCommunityGalleryId("u-001"), false);
  assert.equal(galleryNumberFor({ id: "g79" }), "079");
  assert.equal(galleryNumberFor({ id: "g80" }), "080");
  assert.equal(galleryNumberFor({ id: "g99" }), "099");
  assert.equal(galleryNumberFor({ id: "g100" }), "100");
  assert.equal(galleryNumberFor({ id: "g112" }), "112");
  assert.equal(galleryNumberFor({ id: "g113" }), "113");
  const artwork = communityPostToArtwork(post);
  assert.equal(galleryNumberFor(artwork), "U001");
  assert.equal(artwork.full, post.url);
  assert.equal(artwork.srcSet, "");
  for (const query of ["Ｕ００１", "共有タイトル"])
    assert.deepEqual(
      filterGalleryArtworks([artwork], {
        category: "community",
        query,
        favoritesOnly: true,
        favorites: [id],
        titles: { [id]: "共有タイトル" },
      }),
      [artwork],
    );
});

test("favorites stay local and retain valid shared IDs while asynchronous posts are loading", () => {
  let value = JSON.stringify([id, "g01", "u-unsafe"]);
  const storage = {
    getItem: () => value,
    setItem: (key, next) => {
      assert.equal(key, GALLERY_FAVORITES_KEY);
      value = next;
    },
  };
  assert.deepEqual(readGalleryFavorites(storage, ["g01"]), ["g01"]);
  assert.deepEqual(toggleGalleryFavorite(storage, "g02", ["g01", "g02"]), [id, "g01", "g02"]);
  assert.throws(() => toggleGalleryFavorite(storage, secondId, ["g01"]));
});

test("response validation rejects unsafe image URLs and malformed records and does not display hidden posts", () => {
  const hidden = { ...post, id: secondId, sequence: 2, deletedAt: "2026-10-06T01:00:00Z" };
  const collection = normalizeCommunityGalleryCollection({
    posts: [post, hidden],
    titles: { g01: { title: "共有", version: 1 }, bad: { title: "bad", version: 1 } },
    deletedPosts: [hidden],
  });
  assert.deepEqual(collection.posts, [post]);
  assert.deepEqual(collection.deletedPosts, [hidden]);
  assert.deepEqual(collection.titles, { g01: { title: "共有", version: 1 } });
  assert.equal("ownerId" in collection.posts[0], false);
  for (const change of [
    { url: "javascript:alert(1)" },
    { width: 0 },
    { sequence: 0 },
    { id: "u-unsafe" },
    { canDelete: "true" },
  ])
    assert.throws(() =>
      normalizeCommunityGalleryCollection({ posts: [{ ...post, ...change }], titles: {} }),
    );
});

test("shared titles accept every catalogue ID through 113 and discard unknown or padded aliases", async (t) => {
  const known = Array.from({ length: 113 }, (_, index) => `g${String(index + 1).padStart(2, "0")}`);
  const unknown = ["g00", "g001", "g1", "g0113", "g114", "g999"];
  const entry = { title: "共有の作品名", version: 1 };
  const titles = Object.fromEntries([...known, ...unknown].map((id) => [id, entry]));
  assert.deepEqual(
    normalizeCommunityGalleryCollection({ posts: [], titles }).titles,
    Object.fromEntries(known.map((id) => [id, entry])),
  );
  const fetchMock = t.mock.method(globalThis, "fetch", async (_input, init) => {
    assert.equal(init.method, "PATCH");
    assert.equal(init.headers.get("Authorization"), "Bearer moderator-session");
    assert.equal(JSON.parse(init.body).artworkId, "g113");
    return Response.json(entry);
  });
  assert.deepEqual(
    await updateCommunityGalleryTitle("g113", entry.title, 0, "moderator-session"),
    entry,
  );
  for (const id of unknown)
    await assert.rejects(updateCommunityGalleryTitle(id, entry.title, 0, "moderator-session"));
  assert.equal(fetchMock.mock.callCount(), 1);
});

test("title saves can repeat with the returned version and accept the server's 120-character limit", async (t) => {
  assert.equal(COMMUNITY_GALLERY_TITLE_LIMIT, 120);
  const longTitle = "花".repeat(COMMUNITY_GALLERY_TITLE_LIMIT);
  const saved = [
    { title: "一度目", version: 1 },
    { title: longTitle, version: 2 },
  ];
  const calls = [];
  const fetchMock = t.mock.method(globalThis, "fetch", async (_path, options) => {
    const body = JSON.parse(options.body);
    calls.push(body);
    return Response.json(saved[calls.length - 1]);
  });
  assert.deepEqual(await updateCommunityGalleryTitle("g01", "一度目", 0, "test-token"), saved[0]);
  assert.deepEqual(await updateCommunityGalleryTitle("g01", longTitle, 1, "test-token"), saved[1]);
  await assert.rejects(
    updateCommunityGalleryTitle(
      "g01",
      "花".repeat(COMMUNITY_GALLERY_TITLE_LIMIT + 1),
      2,
      "test-token",
    ),
    /120文字まで/,
  );
  assert.equal(fetchMock.mock.callCount(), 2, "each save uses only its title mutation response");
  assert.deepEqual(
    calls.map(({ artworkId, expectedVersion }) => [artworkId, expectedVersion]),
    [
      ["g01", 0],
      ["g01", 1],
    ],
  );

  const older = { [id]: { title: "古い保存", version: 4 } };
  const newer = { [id]: { title: "新しい保存", version: 5 } };
  assert.deepEqual(mergeCommunityGalleryTitles(newer, older), newer);
  assert.deepEqual(mergeCommunityGalleryTitles(older, newer), newer);
});

test("title rate limits carry a retry interval and allow retrying the unchanged draft", async (t) => {
  const calls = [];
  const fetchMock = t.mock.method(globalThis, "fetch", async (_path, options) => {
    calls.push(JSON.parse(options.body));
    if (calls.length === 1)
      return Response.json(
        { error: "更新が集中しています。", retryAfterSeconds: 4 },
        { status: 429, headers: { "Retry-After": "4" } },
      );
    return Response.json({ title: "再試行後", version: 3 });
  });
  let throttled;
  try {
    await updateCommunityGalleryTitle("g01", "再試行後", 2, "test-token");
  } catch (error) {
    throttled = error;
  }
  assert.ok(throttled instanceof GalleryRequestError);
  assert.equal(throttled.status, 429);
  assert.equal(throttled.retryAfterSeconds, 4);
  assert.equal(
    JSON.stringify(await updateCommunityGalleryTitle("g01", "再試行後", 2, "test-token")),
    JSON.stringify({ title: "再試行後", version: 3 }),
  );
  assert.equal(fetchMock.mock.callCount(), 2);
  assert.deepEqual(calls, [
    { artworkId: "g01", title: "再試行後", expectedVersion: 2 },
    { artworkId: "g01", title: "再試行後", expectedVersion: 2 },
  ]);
});

test("later auth events win over an earlier session read and unmount unsubscribes", async () => {
  for (const event of ["SIGNED_IN", "SIGNED_OUT"]) {
    let finishRead;
    let listener;
    let unsubscriptions = 0;
    const initial = { access_token: "old-token", user: { id: "old-user" } };
    const latest =
      event === "SIGNED_IN" ? { access_token: "new-token", user: { id: "new-user" } } : null;
    const client = {
      auth: {
        getSession: () =>
          new Promise((resolve) => {
            finishRead = resolve;
          }),
        onAuthStateChange: (callback) => {
          listener = callback;
          return {
            data: {
              subscription: {
                unsubscribe: () => {
                  unsubscriptions++;
                },
              },
            },
          };
        },
      },
    };
    const sessions = [];
    const subscription = subscribeGallerySession(client, (session) => sessions.push(session));
    listener(event, latest);
    finishRead({ data: { session: initial }, error: null });
    await subscription.loaded;
    assert.deepEqual(sessions, [latest]);
    subscription.unsubscribe();
    listener("SIGNED_IN", initial);
    assert.deepEqual(sessions, [latest]);
    assert.equal(unsubscriptions, 1);
  }
});

test("a session read completing after unmount never updates page state", async () => {
  let finishRead;
  const sessions = [];
  const client = {
    auth: {
      getSession: () =>
        new Promise((resolve) => {
          finishRead = resolve;
        }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  };
  const subscription = subscribeGallerySession(client, (session) => sessions.push(session));
  subscription.unsubscribe();
  finishRead({ data: { session: { access_token: "old-token" } }, error: null });
  await subscription.loaded;
  assert.deepEqual(sessions, []);
});

test("read-only visitors receive no anonymous account from session observation", async () => {
  let anonymousCalls = 0;
  const client = {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      signInAnonymously: async () => {
        anonymousCalls++;
      },
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
    },
  };
  const sessions = [];
  const observation = subscribeGallerySession(client, (session) => sessions.push(session));
  await observation.loaded;
  observation.unsubscribe();
  assert.deepEqual(sessions, [null]);
  assert.equal(anonymousCalls, 0);
});

test("legacy claim only accepts a previously stored anonymous identity", async () => {
  let session = null;
  let anonymousCalls = 0;
  const client = {
    auth: {
      getSession: async () => ({ data: { session }, error: null }),
      signInAnonymously: async () => {
        anonymousCalls++;
        throw new Error("claim must never create an anonymous account");
      },
    },
  };
  assert.equal(await readLegacyGalleryToken(client), null);
  session = { access_token: "other-token", user: { is_anonymous: false } };
  assert.equal(await readLegacyGalleryToken(client), null);
  session = { access_token: "legacy-token", user: { is_anonymous: true } };
  assert.equal(await readLegacyGalleryToken(client), "legacy-token");
  assert.equal(anonymousCalls, 0);
});

test("explicit claim uses cookie or preview site authentication in addition to the legacy token", async (t) => {
  const tokens = [null, "site-preview-token"];
  const fetch = t.mock.method(globalThis, "fetch", async (path, options) => {
    assert.equal(path, "/api/gallery/claim");
    assert.equal(options.credentials, "same-origin");
    assert.equal(options.method, "POST");
    assert.equal(options.body, undefined);
    assert.equal(options.headers.get("X-Gallery-Legacy-Token"), "legacy-token");
    const token = tokens.shift();
    assert.equal(options.headers.get("Authorization"), token && `Bearer ${token}`);
    return Response.json({ claimed: token ? 0 : 2 });
  });
  await assert.rejects(claimLegacyGalleryPosts(""), /管理情報が見つかりません/);
  assert.equal(await claimLegacyGalleryPosts("legacy-token"), 2);
  assert.equal(await claimLegacyGalleryPosts("legacy-token", "site-preview-token"), 0);
  assert.equal(fetch.mock.callCount(), 2);
});

test("moderator permissions come only from a signed-in gallery viewer response", () => {
  const view = (viewer) =>
    normalizeCommunityGalleryCollection({ posts: [], titles: {}, viewer }).viewer;
  const guest = { signedIn: false, canEditOfficialTitles: false };
  assert.deepEqual(view(), guest);
  assert.deepEqual(view({ signedIn: false, canEditOfficialTitles: true }), guest);
  assert.deepEqual(view({ signedIn: "true", canEditOfficialTitles: true }), guest);
  assert.deepEqual(view({ signedIn: true, canEditOfficialTitles: false }), {
    signedIn: true,
    canEditOfficialTitles: false,
  });
  assert.deepEqual(view({ signedIn: true, canEditOfficialTitles: true }), {
    signedIn: true,
    canEditOfficialTitles: true,
  });
});

test("public reads and authenticated writes use the agreed API with bearer tokens only in headers", async (t) => {
  const calls = [];
  const signedUploads = [];
  t.mock.method(globalThis, "fetch", async (path, options) => {
    calls.push({ path, options });
    const pathname = new URL(String(path), "https://gallery.example").pathname;
    const body =
      options.method === "PATCH"
        ? { title: "新しいタイトル", version: 4 }
        : pathname === "/api/gallery/upload"
          ? { uploadId: id, path: `${id}/source`, token: "stage-token" }
          : pathname === "/api/gallery/upload/complete"
            ? { post }
            : options.method
              ? { ok: true }
              : { posts: [post], titles: {} };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { "Content-Type": "application/json" },
    });
  });
  await readCommunityGallery();
  await readCommunityGallery("test-token");
  assert.equal(calls[0].options.headers.has("Authorization"), false);
  assert.equal(calls[1].path, "/api/gallery?includeDeleted=1");
  await postCommunityGalleryImage(
    new File(["raster"], "gallery-upload.webp", { type: "image/webp" }),
    "test-token",
    {
      storage: {
        from(bucket) {
          assert.equal(bucket, "gallery-upload-staging");
          return {
            async uploadToSignedUrl(path, token, file, options) {
              signedUploads.push({ path, token, file, options });
              return { error: null };
            },
          };
        },
      },
    },
  );
  assert.equal(calls[2].path, "/api/gallery/upload");
  assert.deepEqual(JSON.parse(calls[2].options.body), { size: 6, type: "image/webp" });
  assert.equal(signedUploads.length, 1);
  assert.equal(signedUploads[0].path, `${id}/source`);
  assert.equal(signedUploads[0].token, "stage-token");
  assert.equal(signedUploads[0].file.name, "gallery-upload.webp");
  assert.deepEqual(signedUploads[0].options, { contentType: "image/webp", upsert: false });
  assert.equal(calls[3].path, "/api/gallery/upload/complete");
  assert.deepEqual(JSON.parse(calls[3].options.body), { uploadId: id });
  assert.deepEqual(await updateCommunityGalleryTitle("g01", " 新しいタイトル ", 3, "test-token"), {
    title: "新しいタイトル",
    version: 4,
  });
  assert.deepEqual(JSON.parse(calls[4].options.body), {
    artworkId: "g01",
    title: "新しいタイトル",
    expectedVersion: 3,
  });
  await deleteCommunityGalleryImage(id, "test-token");
  await restoreCommunityGalleryImage(id, "test-token");
  assert.equal(calls[5].options.method, "DELETE");
  assert.equal(calls[6].path, `/api/gallery/${id}/restore`);
  for (const call of calls.slice(1)) {
    assert.equal(call.options.headers.get("Authorization"), "Bearer test-token");
    assert.equal(call.path.includes("test-token"), false);
    assert.equal(call.options.cache, "no-store");
    assert.equal(call.options.credentials, "same-origin");
  }
  await readCommunityGallery(undefined, true);
  assert.equal(calls[7].path, "/api/gallery?includeDeleted=1");
  assert.equal(calls[7].options.headers.has("Authorization"), false);
  assert.equal(calls[7].options.credentials, "same-origin");
});

test("only a matching public post confirms publication, and an uncertain completion never restarts upload", async (t) => {
  const init = "/api/gallery/upload";
  const complete = `${init}/complete`;
  const file = new File(["raster"], "gallery-upload.webp", { type: "image/webp" });
  const interrupted = { before: [], [init]: [init], stage: [init, "stage"] };
  async function attempt(endpoint, response, abortAt) {
    const owner = new AbortController();
    if (abortAt === "before") owner.abort();
    const steps = [];
    const fetch = t.mock.method(globalThis, "fetch", async (path, { signal }) => {
      steps.push(path);
      if (abortAt === path) owner.abort();
      signal?.throwIfAborted();
      if (path !== endpoint)
        return Response.json({ uploadId: id, path: `${id}/source`, token: "stage-token" });
      if (response instanceof Error) throw response;
      return response;
    });
    const client = {
      storage: {
        from: () => ({
          async uploadToSignedUrl() {
            steps.push("stage");
            if (abortAt === "stage") owner.abort();
            return { error: null };
          },
        }),
      },
    };
    try {
      return await postCommunityGalleryImage(file, undefined, client, owner.signal);
    } finally {
      fetch.mock.restore();
      assert.deepEqual(
        steps,
        interrupted[abortAt] ?? (endpoint === init ? [init] : [init, "stage", complete]),
      );
    }
  }

  const failure = (status) =>
    status === 0 ? new TypeError("Failed to fetch") : Response.json({ error: "応答" }, { status });
  const rejected = (status) => (error) =>
    error instanceof GalleryRequestError && error.status === status;
  for (const status of [0, 408, 409, 503]) {
    await assert.rejects(attempt(init, failure(status)), rejected(status), `init ${status}`);
    await assert.rejects(
      attempt(complete, failure(status)),
      GalleryPostUnconfirmedError,
      `complete ${status}`,
    );
  }
  for (const status of [400, 401, 413, 429, 507]) {
    await assert.rejects(
      attempt(complete, failure(status)),
      rejected(status),
      `complete ${status}`,
    );
  }
  for (const response of [
    new Response("invalid JSON"),
    Response.json({}),
    Response.json({ post: { ...post, id: secondId } }),
    Response.json({ post: { ...post, deletedAt: post.createdAt } }),
  ]) {
    await assert.rejects(attempt(complete, response), GalleryPostUnconfirmedError);
  }
  for (const status of [200, 201]) {
    assert.deepEqual(await attempt(complete, Response.json({ post }, { status })), { post });
  }
  // A change of member stops the next step but cannot retract an issued completion.
  for (const step of Object.keys(interrupted)) {
    await assert.rejects(
      attempt(complete, Response.json({ post }), step),
      { name: "AbortError" },
      step,
    );
  }
  assert.deepEqual(await attempt(complete, Response.json({ post }), complete), { post });
});

test("title conflicts expose the latest version and malformed mutations never reach fetch", async (t) => {
  const fetch = t.mock.method(
    globalThis,
    "fetch",
    async () =>
      new Response(
        JSON.stringify({ error: "競合", current: { title: "ほかの利用者のタイトル", version: 5 } }),
        { status: 409 },
      ),
  );
  await assert.rejects(
    updateCommunityGalleryTitle("g01", "下書き", 4, "test-token"),
    (error) =>
      error instanceof GalleryRequestError && error.status === 409 && error.current.version === 5,
  );
  await assert.rejects(updateCommunityGalleryTitle("__proto__", "bad", 0, "test-token"));
  await assert.rejects(updateCommunityGalleryTitle("g01", "x".repeat(121), 0, "test-token"));
  await assert.rejects(deleteCommunityGalleryImage("g01", "test-token"));
  assert.equal(fetch.mock.callCount(), 1);
  await assert.rejects(createGalleryAuthClient({ ready: false }), /準備/);
});

test("a timed out mutation asks visitors to verify the result rather than claiming failure or success", async (t) => {
  t.mock.method(globalThis, "setTimeout", (callback) => {
    queueMicrotask(callback);
    return 0;
  });
  t.mock.method(globalThis, "clearTimeout", () => {});
  t.mock.method(
    globalThis,
    "fetch",
    (_path, options) =>
      new Promise((_resolve, reject) => {
        options.signal.addEventListener("abort", () =>
          reject(new DOMException("aborted", "AbortError")),
        );
      }),
  );
  await assert.rejects(
    updateCommunityGalleryTitle("g01", "公開予定", 0, "test-token"),
    (error) =>
      error instanceof GalleryRequestError &&
      error.status === 408 &&
      /再読み込みで確認/.test(error.message),
  );
});

test("a re-signed image address does not replace one that is still valid", async () => {
  const { createCommunityGalleryUrlKeeper } =
    await import("../src/components/gallery/gallery-community-client.ts");
  let clock = 1_000;
  const keep = createCommunityGalleryUrlKeeper(() => clock);
  const id = "u-11111111-2222-4333-8444-555555555555";
  const post = (token, path = "a.webp") => ({
    id,
    sequence: 1,
    width: 10,
    height: 10,
    url: `https://gallery.supabase.co/storage/v1/object/sign/gallery-images/${path}?token=${token}`,
    createdAt: "2026-01-01T00:00:00Z",
  });
  const first = post("one");
  assert.equal(keep([first])[0], first);
  clock += 29 * 60 * 1000;
  assert.equal(keep([post("two")])[0].url, first.url);
  // A different file is never shown through the earlier address.
  assert.equal(keep([post("three", "b.webp")])[0].url, post("three", "b.webp").url);
  clock += 30 * 60 * 1000;
  assert.equal(keep([post("four", "b.webp")])[0].url, post("four", "b.webp").url);
  // A post that left the list starts again, and a clock set back is not trusted.
  keep([]);
  assert.equal(keep([post("five", "b.webp")])[0].url, post("five", "b.webp").url);
  clock -= 5_000;
  assert.equal(keep([post("six", "b.webp")])[0].url, post("six", "b.webp").url);
});

test("upload artwork separates original and responsive delivery while old posts retain their URL", () => {
  const original = "/original.png?token=one";
  const card = "/card.webp?token=one";
  const display = "/display.webp?token=one";
  const uploaded = { ...post, width: 2400, url: original };
  const work = communityPostToArtwork({
    ...uploaded,
    variants: [
      { width: 1800, url: display },
      { width: 288, url: card },
      { width: 1800, url: "javascript:alert(1)" },
      { width: 900, url: "//other.example/card.webp" },
      { width: 900, url: "/image,invalid.webp" },
      { width: 1200, url: original },
      { width: 3000, url: "/oversized.webp" },
    ],
  });
  assert.equal(work.preview, card);
  assert.equal(work.thumb, card);
  assert.equal(work.medium, display);
  assert.equal(work.full, original);
  assert.equal(work.srcSet, `${card} 288w, ${display} 1800w`);

  const legacy = communityPostToArtwork(uploaded);
  assert.equal(legacy.thumb, original);
  assert.equal(legacy.medium, original);
  assert.equal(legacy.full, original);
  assert.equal(legacy.srcSet, "");
});

test("signed derivative URLs rotate together with the original and react to changed assets", async () => {
  const { createCommunityGalleryUrlKeeper } =
    await import("../src/components/gallery/gallery-community-client.ts");
  let clock = 1_000;
  const keep = createCommunityGalleryUrlKeeper(() => clock);
  const signed = (token, display = "display.webp") => ({
    ...post,
    width: 2400,
    url: `/original.png?token=${token}`,
    variants: [
      { width: 288, url: `/card.webp?token=${token}` },
      { width: 1800, url: `/${display}?token=${token}` },
    ],
  });
  const first = signed("one");
  assert.deepEqual(keep([first]), [first]);
  clock += 29 * 60 * 1000;
  assert.deepEqual(keep([signed("two")]), [first]);
  clock += 60 * 1000;
  const third = signed("three");
  assert.deepEqual(keep([third]), [third]);
  const changed = signed("four", "display-new.webp");
  assert.deepEqual(keep([changed]), [changed]);
});

test("a member read refused as signed out falls back to the public listing", async (t) => {
  const paths = [];
  let status = 401;
  t.mock.method(globalThis, "fetch", async (path) => {
    paths.push(String(path));
    const member = String(path).includes("includeDeleted");
    return new Response(
      JSON.stringify(
        member
          ? { error: "削除した自分の投稿を見るにはログインしてください。" }
          : { posts: [], titles: {}, viewer: { signedIn: false, canEditOfficialTitles: false } },
      ),
      { status: member ? status : 200, headers: { "Content-Type": "application/json" } },
    );
  });
  const collection = await readCommunityGallery(undefined, true);
  assert.deepEqual(paths, ["/api/gallery?includeDeleted=1", "/api/gallery"]);
  assert.equal(collection.viewer.signedIn, false);
  status = 503;
  await assert.rejects(readCommunityGallery(undefined, true), (error) => error.status === 503);
  assert.equal(paths.length, 3, "other failures are not retried as a public read");
});
