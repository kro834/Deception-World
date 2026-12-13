import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";
import { localEnvironment, localUrl } from "./harness/runtime.mjs";

export const base = localUrl(process.env.BASE_URL || "http://127.0.0.1:8877");
export const engine = process.env.PW_ENGINE || "chromium";
assert.ok(["chromium", "webkit"].includes(engine), `Unknown browser: ${engine}`);

const date = "2026-12-01T00:00:00Z";
export const member = {
  user: {
    id: "fixture-member", name: "テスト", email: "member@example.invalid",
    emailVerified: true, createdAt: date, updatedAt: date,
  },
  session: { id: "fixture-session", userId: "fixture-member", expiresAt: "2099-01-01T00:00:00Z" },
};

export const pixel = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=",
  "base64",
);

export function launchPostBrowser() {
  return (engine === "webkit" ? webkit : chromium).launch({
    env: localEnvironment(),
    channel: engine === "chromium" && !process.env.PW_CHROMIUM_EXECUTABLE
      ? process.env.PW_BROWSER_CHANNEL
      : undefined,
    executablePath: engine === "chromium" ? process.env.PW_CHROMIUM_EXECUTABLE : undefined,
  });
}

// Stop the fixture page before removing its network guard. Keep the request
// context alive until the last local response has been served and disposed.
export async function closePostFixture(context) {
  try {
    await Promise.all(context.pages().map((page) => page.close()));
    await context.unrouteAll({ behavior: "wait" });
  } finally {
    await context.close();
  }
}

// Each test handles its own synthetic writes and account/API reads. Serve only
// the local entry page and static resources. Never follow a preview redirect.
export async function servePostResource(route, entry, issues) {
  const request = route.request();
  const { origin, pathname } = new URL(request.url());
  const method = request.method();
  if (method !== "GET" && method !== "HEAD") {
    issues.push(`blocked unexpected ${method} ${pathname}`);
    return route.abort();
  }
  if (origin !== base || /^\/(api|auth|storage|rest|_server)(\/|$)/.test(pathname))
    return route.abort();
  if (request.resourceType() === "image" || /\.(png|webp|avif|jpe?g|gif|ico)$/i.test(pathname))
    return route.fulfill({ contentType: "image/png", body: pixel });
  if (pathname !== entry && !/\.(m?js|css|woff2?|json)$/.test(pathname)) return route.abort();
  const response = await route.fetch({ maxRedirects: 0 }).catch(() => null);
  if (!response) return route.abort();
  try {
    if (response.status() >= 300 && response.status() < 400) {
      issues.push(`blocked preview redirect from ${pathname}`);
      return await route.abort();
    }
    return await route.fulfill({ response });
  } finally {
    await response.dispose();
  }
}
