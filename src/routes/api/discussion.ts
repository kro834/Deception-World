import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "@/lib/method-not-allowed";
import { discussionResponse } from "@/lib/discussion/service.server";

export const Route = createFileRoute("/api/discussion")({
  server: {
    handlers: {
      // Any other method gets 405, not the page shell.
      ANY: () => methodNotAllowed("GET, POST"),
      GET: ({ request }) => discussionResponse(request),
      POST: ({ request }) => discussionResponse(request),
    },
  },
});
