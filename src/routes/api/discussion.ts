import { createFileRoute } from "@tanstack/react-router";
import { discussionResponse } from "@/lib/discussion/service.server";

export const Route = createFileRoute("/api/discussion")({
  server: {
    handlers: {
      GET: ({ request }) => discussionResponse(request),
      POST: ({ request }) => discussionResponse(request),
    },
  },
});
