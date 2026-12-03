import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { createServer as createHttpServer } from "node:http";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createServer } from "vite";

test("dedicated site accounts register, sign in and revoke their own cookie sessions", async () => {
  delete process.env.DATABASE_URL;
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
  process.env.NODE_ENV = "development";
  process.env.SITE_AUTH_MODE = "local";
  process.env.VITE_AUTH_ENABLED = "true";
  // Fixture credentials verify that mode wins even when legacy vars exist.
  process.env.GROK_AUTH_CLIENT_ID = "legacy-test-client";
  process.env.GROK_AUTH_CLIENT_SECRET = "legacy-test-secret";
  const origin = "http://localhost:8080";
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
  try {
    const { auth, authConfigured, SESSION_TOKEN_COOKIE } = await server.ssrLoadModule(
      "/src/lib/auth/server.ts",
    );
    const { handleAuthPopupRequest } = await server.ssrLoadModule("/src/lib/auth/popup.server.ts");
    assert.ok(authConfigured);
    assert.equal(SESSION_TOKEN_COOKIE, "__Host-dw-member.session_token");
    async function request(path, body, extraHeaders = {}) {
      const headers = new Headers({ origin, "x-forwarded-for": "192.0.2.10", ...extraHeaders });
      if (body !== undefined) headers.set("content-type", "application/json");
      return auth.handler(new Request(new URL("/api/auth/" + path, origin), {
        method: body === undefined ? "GET" : "POST",
        headers,
        body: body === undefined ? undefined : JSON.stringify(body),
      }));
    }
    function cookie(response) {
      const value = response.headers.getSetCookie().find((header) =>
        header.startsWith(SESSION_TOKEN_COOKIE + "=")
      );
      assert.match(value, /; Secure/);
      assert.match(value, /; HttpOnly/);
      return value.split(";")[0];
    }

    const email = randomUUID() + "@example.invalid";
    const password = "local-test-only-password";
    const account = { name: "テスト会員", email, password };
    const foreign = await request("sign-up/email", account, { origin: "https://sample.invalid" });
    assert.equal(foreign.status, 403);
    const short = await request("sign-up/email", { ...account, password: "short" });
    assert.equal(short.status, 400);
    const registered = await request("sign-up/email", account);
    assert.equal(registered.status, 200);
    const registeredCookie = cookie(registered);
    const { user, token } = await registered.json();
    assert.equal(user.emailVerified, false);
    assert.equal(user.role, undefined);
    const { internalAdapter } = await auth.$context;
    const accounts = await internalAdapter.findAccounts(user.id);
    assert.equal(accounts.length, 1);
    assert.equal(accounts[0].providerId, "credential");
    assert.notEqual(accounts[0].password, password);

    const signedIn = await request("get-session", undefined, { cookie: registeredCookie });
    assert.equal((await signedIn.json()).user.id, user.id);
    const bearerSession = await request("get-session", undefined, { authorization: "Bearer " + token });
    assert.equal(await bearerSession.json(), null);
    const legacyCookie = registeredCookie.replace("__Host-dw-member", "__Host-grok-auth");
    assert.equal(await (await request("get-session", undefined, { cookie: legacyCookie })).json(), null);
    assert.equal((await request("sign-in/oauth2", { providerId: "grok-google" })).status, 404);
    assert.equal((await handleAuthPopupRequest(new Request(origin + "/auth/popup?done=1", {
      headers: { cookie: registeredCookie },
    }))).status, 404);

    const { discussionResponse } = await server.ssrLoadModule("/src/lib/discussion/service.server.ts");
    const { DISCUSSION_EPISODE_TARGET: target } = await server.ssrLoadModule(
      "/src/lib/discussion/contract.ts",
    );
    async function discussion(change, sessionCookie) {
      const headers = new Headers({ origin, "content-type": "application/json" });
      if (sessionCookie) headers.set("cookie", sessionCookie);
      return discussionResponse(new Request(new URL("/api/discussion", origin), {
        method: "POST",
        headers,
        body: JSON.stringify({ target, ...change }),
      }));
    }
    const comment = { action: "post", requestId: randomUUID(), body: "第6話の感想" };
    assert.equal((await discussion(comment)).status, 401);
    const posted = await discussion(comment, registeredCookie);
    assert.equal(posted.status, 200);
    assert.equal((await discussion({ action: "hide", commentId: randomUUID() }, registeredCookie)).status, 403);
    assert.equal((await request("sign-up/email", account)).status, 422);
    assert.equal((await request("sign-out", {}, { cookie: registeredCookie })).status, 200);
    assert.equal(await (await request("get-session", undefined, { cookie: registeredCookie })).json(), null);
    const retry = await request("sign-in/email", { email, password: "incorrect-test-password" });
    assert.equal(retry.status, 401);
    const authenticated = await request("sign-in/email", { email, password });
    assert.equal(authenticated.status, 200);
    assert.equal((await authenticated.json()).user.id, user.id);
    assert.notEqual(cookie(authenticated), registeredCookie);
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const denied = await request("sign-in/email", { email, password: "incorrect-test-password" });
      assert.equal(denied.status, 401);
    }
    assert.equal((await request("sign-in/email", { email, password })).status, 429);
  } finally {
    await server.close();
  }
});
