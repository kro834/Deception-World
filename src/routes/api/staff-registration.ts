import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "@/lib/method-not-allowed";
import { redeemOperatorEnrollment } from "@/lib/site-operator.server";

export const Route = createFileRoute("/api/staff-registration")({
  server: {
    handlers: {
      // Any other method gets 405, not the page shell.
      ANY: () => methodNotAllowed("POST"),
      GET: () => methodNotAllowed("POST"),
      POST: ({ request }) => redeemOperatorEnrollment(request),
    },
  },
});
