import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { createServer as createHttpServer } from "node:http";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createServer } from "vite";

const origin = "http://localhost:8080";

test("operator enrollment only accepts one signed-in member and leaves a permanent consumed slot", async () => {
  delete process.env.DATABASE_URL;
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
  process.env.NODE_ENV = "development";
  process.env.VITE_AUTH_ENABLED = "true";
  process.env.SITE_AUTH_MODE = "local";
  process.env.BETTER_AUTH_URL = origin;

  const server = await createServer({
    root: fileURLToPath(new URL("../", import.meta.url)),
    configFile: false,
    appType: "custom",
    resolve: { alias: { "@": fileURLToPath(new URL("../src", import.meta.url)) } },
    server: { middlewareMode: true, hmr: { server: createHttpServer() }, watch: null },
    optimizeDeps: { noDiscovery: true },
    logLevel: "error",
  });
  let pg;
  try {
    const { auth, SESSION_TOKEN_COOKIE } = await server.ssrLoadModule("/src/lib/auth/server.ts");
    const { getPglite } = await server.ssrLoadModule("/src/lib/db.ts");
    const { isSiteOperator, operatorEnrollmentReady, redeemOperatorEnrollment } =
      await server.ssrLoadModule("/src/lib/site-operator.server.ts");

    async function register() {
      const registered = await auth.handler(
        new Request(origin + "/api/auth/sign-up/email", {
          method: "POST",
          headers: { origin, "Content-Type": "application/json" },
          body: JSON.stringify({
            name: "会員",
            email: randomUUID() + "@example.invalid",
            password: "test-only-password-843",
          }),
        }),
      );
      assert.equal(registered.status, 200);
      const { user } = await registered.json();
      const cookie = registered.headers
        .getSetCookie()
        .find((value) => value.startsWith(SESSION_TOKEN_COOKIE + "="))
        ?.split(";")[0];
      assert.ok(cookie);
      return { cookie, id: user.id };
    }

    const [first, second] = [await register(), await register()];
    pg = await getPglite();
    await pg.exec(`
      create schema dw_site_private;
      create role dw_site_runtime nologin noinherit;
      create role anon nologin;
      grant usage on schema dw_site_private to dw_site_runtime, anon;
      create table dw_site_private."user" (id text primary key);
      insert into dw_site_private."user" select id from public."user";
      grant select on dw_site_private."user" to dw_site_runtime;
    `);
    const migration = await readFile(
      new URL("../migrations/0006_site_operator.sql", import.meta.url),
      "utf8",
    );
    await pg.transaction(async (tx) => {
      await tx.exec("set local search_path to dw_site_private, pg_temp");
      await tx.exec(migration);
    });

    const code = randomBytes(48).toString("base64url");
    const runtime = {
      origin: () => origin,
      code: () => code,
      sql:
        async () =>
        (strings, ...values) =>
          pg.transaction(async (tx) => {
            await tx.exec("set local role dw_site_runtime");
            const statement = strings.reduce((sql, part, index) =>
              index ? sql + "$" + index + part : part,
            );
            return (await tx.query(statement, values)).rows;
          }),
    };

    function request(cookie, body, options = {}) {
      return new Request(origin + "/api/staff-registration", {
        method: "POST",
        headers: {
          origin,
          "content-type": "text/plain",
          ...(cookie ? { cookie } : {}),
          ...options.headers,
        },
        body,
        ...options.init,
      });
    }
    const redeem = (...args) => redeemOperatorEnrollment(request(...args), runtime);

    // The real preview backend is never a qualifying operator store.
    process.env.OPS_ENROLLMENT_CODE = code;
    process.env.DISCUSSION_MODERATOR_USER_IDS = first.id;
    assert.equal(await operatorEnrollmentReady(), false);
    assert.equal(await operatorEnrollmentReady(runtime), true);
    const withoutCode = { ...runtime, code: () => null };
    assert.equal(await operatorEnrollmentReady(withoutCode), false);
    assert.equal(await isSiteOperator(first.id), false);
    assert.equal((await redeemOperatorEnrollment(request(first.cookie, code))).status, 503);

    assert.equal((await redeem(null, code)).status, 401);
    assert.equal(
      (await redeem(first.cookie, code, { headers: { origin: "https://foreign.invalid" } })).status,
      403,
    );
    assert.equal(
      (await redeem(first.cookie, code, { headers: { "sec-fetch-site": "same-site" } })).status,
      403,
    );
    assert.equal((await redeem(first.cookie, "wrong-code")).status, 403);
    // A media type is case-insensitive: only a body that is not plain text is 415.
    const mixedCase = { headers: { "content-type": "Text/Plain; charset=UTF-8" } };
    assert.equal((await redeem(first.cookie, "wrong-code", mixedCase)).status, 403);
    assert.equal(
      (await redeem(first.cookie, code, { headers: { "content-type": "application/json" } }))
        .status,
      415,
    );
    assert.equal(
      (await redeem(first.cookie, JSON.stringify({ code, userId: second.id }))).status,
      403,
    );
    assert.equal(
      (await redeem(first.cookie, code, { headers: { "content-length": "1000" } })).status,
      400,
    );
    const oversized = new ReadableStream({
      start(controller) {
        controller.enqueue(new Uint8Array(257));
        controller.close();
      },
    });
    assert.equal((await redeem(first.cookie, oversized, { init: { duplex: "half" } })).status, 400);

    const responses = await Promise.all([redeem(first.cookie, code), redeem(second.cookie, code)]);
    assert.deepEqual(responses.map((response) => response.status).sort(), [204, 409]);
    for (const response of responses) {
      assert.equal(response.headers.get("Cache-Control"), "no-store");
      assert.equal(await response.text(), "");
    }

    const winner = responses[0].status === 204 ? first : second;
    const loser = winner === first ? second : first;
    const assigned = await pg.query("select user_id from dw_site_private.site_operator_enrollment");
    assert.deepEqual(assigned.rows, [{ user_id: winner.id }]);
    assert.equal(await operatorEnrollmentReady(withoutCode), true);
    assert.equal((await redeem(winner.cookie, code)).status, 409);
    await assert.rejects(
      pg.transaction(async (tx) => {
        await tx.exec("set local role dw_site_runtime");
        await tx.exec("delete from dw_site_private.site_operator_enrollment");
      }),
      /permission denied/,
    );
    await assert.rejects(
      pg.transaction(async (tx) => {
        await tx.exec("set local role anon");
        await tx.exec("select * from dw_site_private.site_operator_enrollment");
      }),
      /permission denied/,
    );
    await pg.query('delete from dw_site_private."user" where id = $1', [winner.id]);
    const consumed = await pg.query("select user_id from dw_site_private.site_operator_enrollment");
    assert.deepEqual(consumed.rows, [{ user_id: null }]);
    assert.equal(await operatorEnrollmentReady(runtime), false);
    assert.equal((await redeem(loser.cookie, code)).status, 409);
  } finally {
    await pg?.close();
    await server.close();
  }
});
