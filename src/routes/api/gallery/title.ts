import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "@/lib/method-not-allowed";

export const Route = createFileRoute("/api/gallery/title")({
  server: {
    handlers: {
      // Any other method gets 405, not the page shell.
      ANY: () => methodNotAllowed("PATCH"),
      GET: () => methodNotAllowed("PATCH"),
      PATCH: async ({ request }) => {
        const { galleryRoute, patchGalleryTitle } = await import("@/lib/gallery.server");
        return galleryRoute(() => patchGalleryTitle(request));
      },
    },
  },
});
