import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "@/lib/method-not-allowed";
import { auth, authConfigured, localSiteAuth } from "@/lib/auth/server";

async function handleAuth(request: Request) {
  if (localSiteAuth && !authConfigured) {
    return Response.json({ code: "AUTH_UNAVAILABLE" }, { status: 503 });
  }
  // HEAD reaches the GET handler, but Better Auth only routes GET (HEAD got 404).
  if (request.method === "HEAD") {
    const response = await auth.handler(new Request(request, { method: "GET" }));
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
