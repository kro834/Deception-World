import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "@/lib/method-not-allowed";
import { auth, authConfigured, localSiteAuth } from "@/lib/auth/server";

function handleAuth(request: Request) {
  if (localSiteAuth && !authConfigured) {
    return Response.json({ code: "AUTH_UNAVAILABLE" }, { status: 503 });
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
