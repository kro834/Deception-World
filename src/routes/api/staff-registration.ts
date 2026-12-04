import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "@/lib/method-not-allowed";
import { redeemOperatorEnrollment } from "@/lib/site-operator.server";

export const Route = createFileRoute("/api/staff-registration")({
  server: {
    handlers: {
      GET: () => methodNotAllowed("POST"),
      POST: ({ request }) => redeemOperatorEnrollment(request),
    },
  },
});
