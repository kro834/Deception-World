import { createFileRoute } from "@tanstack/react-router";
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
      GET: ({ request }) => handleAuth(request),
      POST: ({ request }) => handleAuth(request),
    },
  },
});
