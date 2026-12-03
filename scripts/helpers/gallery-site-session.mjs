import { createHmac, randomUUID } from "node:crypto";
import { createServer as createHttpServer } from "node:http";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

export async function galleryTestSession(t, { enabled = true } = {}) {
  delete process.env.DATABASE_URL;
  delete process.env.VERCEL;
  delete process.env.VERCEL_ENV;
  process.env.VITE_AUTH_ENABLED = String(enabled);
  process.env.BETTER_AUTH_SECRET = randomUUID() + randomUUID();
  process.env.BETTER_AUTH_URL = "https://gallery.example";
  const server = await createServer({
    root: fileURLToPath(new URL("../../", import.meta.url)),
    configFile: false,
    appType: "custom",
    resolve: { alias: { "@": fileURLToPath(new URL("../../src", import.meta.url)) } },
    server: { middlewareMode: true, hmr: { server: createHttpServer() }, watch: null },
    optimizeDeps: { noDiscovery: true },
    logLevel: "error",
  });
  t.after(() => server.close());
  const { auth } = await server.ssrLoadModule("/src/lib/auth/server.ts");
  const { internalAdapter, authCookies, secret } = await auth.$context;
  const author = await internalAdapter.createUser({
    email: randomUUID() + "@example.invalid",
    name: "展示者",
    emailVerified: true,
  });
  const { token } = await internalAdapter.createSession(author.id);
  const api = await server.ssrLoadModule("/src/lib/gallery.server.ts");
  const uploadApi = await server.ssrLoadModule("/src/lib/gallery-upload.server.ts");
  const signature = createHmac("sha256", secret).update(token).digest("base64");
  return {
    ...api,
    ...uploadApi,
    memberId: author.id,
    token,
    cookie: authCookies.sessionToken.name + "=" + encodeURIComponent(token + "." + signature),
    revoke: () => internalAdapter.deleteSession(token),
  };
}
