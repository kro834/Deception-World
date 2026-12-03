import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/api/gallery/claim")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { claimLegacyGallery, galleryRoute } = await import("@/lib/gallery.server");
        return galleryRoute(() => claimLegacyGallery(request));
      },
    },
  },
});
