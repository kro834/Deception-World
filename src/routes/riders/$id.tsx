import { createFileRoute, notFound } from "@tanstack/react-router";
import { validateInquirySearch } from "@/lib/inquiry-guides";
import { RiderPage } from "@/components/world/rider-page";
import { createRiderHead, isRiderRouteId } from "@/lib/world-head";

export const Route = createFileRoute("/riders/$id")({
  validateSearch: validateInquirySearch,
  beforeLoad: ({ params }) => {
    if (!isRiderRouteId(params.id)) throw notFound();
  },
  component: RiderRoute,
  head: ({ params }) => createRiderHead(params.id),
});

function RiderRoute() {
  const { id } = Route.useParams();
  // The router keeps this route's component mounted when only $id changes.
  // A new rider is a new file: its reader part, orbit art and dialogs start
  // over, as they do between the separate character and 六詠 routes.
  return <RiderPage key={id} id={id} />;
}
