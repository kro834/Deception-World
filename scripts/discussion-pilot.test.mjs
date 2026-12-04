import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer as createHttpServer } from "node:http";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createServer } from "vite";
import { accountReturnLocation } from "../src/lib/auth/account-return.ts";
import {
  DISCUSSION_EPISODE_TARGET as episode,
  DISCUSSION_GALLERY_TARGET as artwork,
  discussionEpisodeImage,
} from "../src/lib/discussion/contract.ts";
import {
  discussionImageTarget,
  isRegisteredDiscussionTarget,
} from "../src/lib/discussion/registry.ts";

test("login preserves the episode or gallery destination and only returns to site pages", () => {
  const gallery = "/gallery?work=g68#discussion-gallery-g68";
  const article = "/world/ep/06#discussion-world-ep-06";
  assert.equal(accountReturnLocation(gallery), gallery);
  assert.equal(accountReturnLocation(article), article);
  assert.equal(accountReturnLocation("/"), "/");
  for (const value of [
    undefined,
    "https://example.invalid/",
    "//example.invalid/",
    "/.//example.invalid/",
    "/%2fexample.invalid/",
    "/%6cogin",
    "/login?returnTo=/world",
    "/api/auth/ok",
  ]) {
    assert.equal(accountReturnLocation(value), "/world");
  }
});

test("the pilot episode and gallery retain their identifiers", async () => {
  assert.ok(await isRegisteredDiscussionTarget(episode));
  assert.ok(await isRegisteredDiscussionTarget(artwork));
  assert.equal(discussionEpisodeImage("/episodes/06/still-01.webp").target, "image:ep06-still-01");
  assert.equal(discussionEpisodeImage("/episodes/05/still-01.webp"), null);
  const cover = discussionEpisodeImage("/episode-06-rexonance.webp");
  const still = discussionEpisodeImage("/episodes/06/still-04.webp");
  assert.equal(cover.target, still.target);
  assert.notEqual(cover.anchor, still.anchor);
  assert.equal(await isRegisteredDiscussionTarget("image:gallery-unknown"), false);
  assert.notEqual(episode, artwork);
});

test("real sessions enforce public discussion, ownership, idempotency and moderation", async () => {
  // Always run against the app's disposable embedded database.
  delete process.env.DATABASE_URL;
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
  const origin = "http://localhost:8080";
  process.env.BETTER_AUTH_URL = origin;
  process.env.VITE_AUTH_ENABLED = "true";
  const root = fileURLToPath(new URL("../", import.meta.url));
  const server = await createServer({
    root,
    configFile: false,
    appType: "custom",
    resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
    server: { middlewareMode: true, hmr: { server: createHttpServer() }, watch: null },
    optimizeDeps: { noDiscovery: true },
    logLevel: "error",
  });
  try {
    const { discussionResponse } = await server.ssrLoadModule(
      "/src/lib/discussion/service.server.ts",
    );
    const { auth } = await server.ssrLoadModule("/src/lib/auth/server.ts");
    const { internalAdapter } = await auth.$context;
    const identities = await Promise.all(
      ["投稿者", "閲覧者", "運営"].map(async (name) => {
        const email = randomUUID() + "@example.invalid";
        const user = await internalAdapter.createUser({ name, email, emailVerified: true });
        const session = await internalAdapter.createSession(user.id);
        return { id: user.id, name, email, token: session.token };
      }),
    );
    const [author, reader, moderator] = identities;
    process.env.DISCUSSION_MODERATOR_USER_IDS = moderator.id;
    async function request({
      actor,
      change,
      target = episode,
      view,
      commentIds,
      status = 200,
    } = {}) {
      const url = new URL("/api/discussion", origin);
      url.searchParams.set("target", target);
      if (view) url.searchParams.set("view", view);
      if (commentIds) url.searchParams.set("commentIds", commentIds);
      const headers = new Headers({ origin, "content-type": "application/json" });
      if (actor) headers.set("authorization", "Bearer " + actor.token);
      const response = await discussionResponse(
        new Request(url, {
          method: change ? "POST" : "GET",
          headers,
          body: change ? JSON.stringify({ target, ...change }) : undefined,
        }),
      );
      const payload = await response.json();
      assert.equal(response.status, status, JSON.stringify(payload));
      assert.match(response.headers.get("cache-control"), /no-store/);
      return payload;
    }

    const post = { action: "post", requestId: randomUUID(), body: "第6話の感想" };
    for (const target of [
      "page:no-such-route",
      "image:asset-not-in-public",
      "image:gallery-g999",
    ]) {
      await request({ target, status: 400 });
      await request({ target, actor: author, change: post, status: 400 });
    }
    const page = "page:dream-chapter";
    const image = await discussionImageTarget("/dream-chapter-lord-chaos-spec.jpeg");
    assert.match(image, /^image:asset-dream-chapter-lord-chaos-spec-[a-f0-9]{32}$/);
    await request({ target: page, actor: author, change: post });
    await request({ target: image, actor: author, change: { action: "like", liked: true } });
    assert.equal((await request({ target: page })).commentCount, 1);
    assert.equal((await request({ target: page })).likeCount, 0);
    assert.equal((await request({ target: image })).commentCount, 0);
    assert.equal((await request({ target: image })).likeCount, 1);
    await request({ change: post, status: 401 });
    await Promise.all([
      request({ actor: author, change: post }),
      request({ actor: author, change: post }),
    ]);
    const firstRead = await request();
    assert.equal(firstRead.commentCount, 1);
    const [comment] = firstRead.comments;
    assert.equal(comment.body, post.body);
    assert.match(comment.authorName, /^読者 [\da-f]{4,}$/i);
    assert.deepEqual(Object.keys(comment).sort(), [
      "authorName",
      "body",
      "createdAt",
      "editedAt",
      "id",
      "likeCount",
    ]);
    const serialized = JSON.stringify(firstRead);
    for (const privateValue of [author.id, author.name, author.email]) {
      assert.ok(!serialized.includes(privateValue));
    }
    assert.equal((await request({ target: artwork })).commentCount, 0);
    const commentId = comment.id;
    const edit = { action: "edit", commentId, body: "修正した感想" };
    await request({ actor: reader, change: edit, status: 403 });
    await request({ actor: author, change: edit });
    const liked = { action: "like", commentId, liked: true };
    await request({ actor: reader, change: { ...liked, action: ["like"] }, status: 400 });
    const commentLikes = await Promise.all([
      request({ actor: reader, change: liked }),
      request({ actor: reader, change: liked }),
    ]);
    assert.deepEqual(
      commentLikes.map(({ likeCount }) => likeCount),
      [1, 1],
    );
    const pageLike = { action: "like", liked: true };
    assert.equal((await request({ actor: reader, change: pageLike })).likeCount, 1);
    assert.equal((await request({ actor: author, change: pageLike })).likeCount, 2);
    assert.equal(
      (await request({ actor: author, change: { ...pageLike, liked: false } })).likeCount,
      1,
    );
    const own = await request({ actor: author, view: "viewer", commentIds: commentId });
    const other = await request({ actor: reader, view: "viewer", commentIds: commentId });
    assert.deepEqual(own.ownCommentIds, [commentId]);
    assert.deepEqual(other.ownCommentIds, []);
    assert.deepEqual(other.likedCommentIds, [commentId]);
    assert.equal(other.liked, true);
    assert.equal((await request()).comments[0].likeCount, 1);

    await request({
      actor: reader,
      change: { action: "report", commentId, reason: "運営に確認を依頼" },
    });
    await request({ actor: reader, view: "moderation", status: 403 });
    await request({ actor: moderator, change: { action: "hide", commentId } });
    const hidden = await request();
    assert.equal(hidden.commentCount, 0);
    assert.deepEqual(hidden.comments, []);
    const moderation = await request({ actor: moderator, view: "moderation" });
    assert.equal(moderation.reports[0].commentId, commentId);
    assert.equal(moderation.history[0].hidden, true);
    await request({ actor: moderator, change: { action: "restore", commentId } });
    const restored = await request();
    assert.equal(restored.comments[0].body, edit.body);
    assert.ok(restored.comments[0].editedAt);
    await request({ actor: author, change: { action: "delete", commentId } });
    assert.equal((await request()).commentCount, 0);
    await request({ actor: moderator, change: { action: "restore", commentId }, status: 404 });

    // Only zero-width or invisible characters is as empty as no text.
    const empty = await request({
      actor: author,
      change: { action: "post", requestId: randomUUID(), body: "  " },
      status: 400,
    });
    for (const body of ["​", "‌‍", "⁠﻿", " ​\n"]) {
      const invisible = await request({
        actor: author,
        change: { action: "post", requestId: randomUUID(), body },
        status: 400,
      });
      assert.equal(invisible.error, empty.error);
    }

    // A refused write names the real rest of the user's minute.
    let limited;
    for (let attempt = 0; attempt < 40 && !limited; attempt += 1) {
      const response = await discussionResponse(
        new Request(new URL("/api/discussion", origin), {
          method: "POST",
          headers: {
            origin,
            "content-type": "application/json",
            authorization: "Bearer " + reader.token,
          },
          body: JSON.stringify({ target: episode, action: "like", liked: true }),
        }),
      );
      if (response.status === 429) limited = response;
      else assert.equal(response.status, 200);
    }
    assert.ok(limited, "the write limit answers 429");
    const retryAfter = Number(limited.headers.get("retry-after"));
    assert.ok(Number.isInteger(retryAfter) && retryAfter >= 1 && retryAfter <= 60, String(retryAfter));
    assert.equal((await limited.json()).error, "少し時間をおいてから再度お試しください。");

    await internalAdapter.deleteSession(author.token);
    await request({ actor: author, change: post, status: 401 });
  } finally {
    await server.close();
  }
});
