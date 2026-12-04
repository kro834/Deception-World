import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "@/lib/method-not-allowed";

export const Route = createFileRoute("/api/gallery/")({
  server: {
    handlers: {
      // Any other method gets 405, not the page shell.
      ANY: () => methodNotAllowed("GET, POST"),
      GET: async ({ request }) => {
        const { galleryRoute, getGallery } = await import("@/lib/gallery.server");
        return galleryRoute(() => getGallery(request));
      },
      POST: async ({ request }) => {
        const { galleryRoute, postGallery } = await import("@/lib/gallery.server");
        return galleryRoute(() => postGallery(request));
      },
    },
  },
});
