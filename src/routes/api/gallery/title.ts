import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "@/lib/method-not-allowed";

export const Route = createFileRoute("/api/gallery/title")({
  server: {
    handlers: {
      GET: () => methodNotAllowed("PATCH"),
      PATCH: async ({ request }) => {
        const { galleryRoute, patchGalleryTitle } = await import("@/lib/gallery.server");
        return galleryRoute(() => patchGalleryTitle(request));
      },
    },
  },
});
