import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "@/lib/method-not-allowed";

export const Route = createFileRoute("/api/gallery/claim")({
  server: {
    handlers: {
      GET: () => methodNotAllowed("POST"),
      POST: async ({ request }) => {
        const { claimLegacyGallery, galleryRoute } = await import("@/lib/gallery.server");
        return galleryRoute(() => claimLegacyGallery(request));
      },
    },
  },
});
