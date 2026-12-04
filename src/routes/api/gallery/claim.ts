import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "@/lib/method-not-allowed";

export const Route = createFileRoute("/api/gallery/claim")({
  server: {
    handlers: {
      // Any other method gets 405, not the page shell.
      ANY: () => methodNotAllowed("POST"),
      GET: () => methodNotAllowed("POST"),
      POST: async ({ request }) => {
        const { claimLegacyGallery, galleryRoute } = await import("@/lib/gallery.server");
        return galleryRoute(() => claimLegacyGallery(request));
      },
    },
  },
});
