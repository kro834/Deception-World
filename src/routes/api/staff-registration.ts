import { createFileRoute } from "@tanstack/react-router";
import { redeemOperatorEnrollment } from "@/lib/site-operator.server";

export const Route = createFileRoute("/api/staff-registration")({
  server: {
    handlers: {
      POST: ({ request }) => redeemOperatorEnrollment(request),
    },
  },
});
