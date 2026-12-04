import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "@/lib/method-not-allowed";
import { auth, authConfigured, localSiteAuth } from "@/lib/auth/server";

async function handleAuth(request: Request) {
  if (localSiteAuth && !authConfigured) {
    return Response.json({ code: "AUTH_UNAVAILABLE" }, { status: 503 });
  }
  // HEAD reaches the GET handler, but Better Auth only routes GET (HEAD got 404).
  // Only the read-only endpoints answer it: a HEAD on a callback (a link
  // checker) must not use up its one-time code before the real GET.
  if (request.method === "HEAD") {
    const path = new URL(request.url).pathname;
    if (!/\/api\/auth\/(?:ok|get-session)\/?$/.test(path)) return auth.handler(request);
    const response = await auth.handler(new Request(request, { method: "GET" }));
    await response.body?.cancel().catch(() => undefined);
    return new Response(null, {
      status: response.status,
      statusText: response.statusText,
      headers: response.headers,
    });
  }
  return auth.handler(request);
}

export const Route = createFileRoute("/api/auth/$")({
  server: {
    handlers: {
      // Any other method gets 405, not the page shell.
      ANY: () => methodNotAllowed("GET, POST"),
      GET: ({ request }) => handleAuth(request),
      POST: ({ request }) => handleAuth(request),
    },
  },
});
