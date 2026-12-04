import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "@/lib/method-not-allowed";

export const Route = createFileRoute("/api/gallery/$id/restore")({
  server: {
    handlers: {
      // Any other method gets 405, not the page shell.
      ANY: () => methodNotAllowed("POST"),
      GET: () => methodNotAllowed("POST"),
      POST: async ({ request, params }) => {
        const { galleryRoute, setGalleryDeleted } = await import("@/lib/gallery.server");
        return galleryRoute(() => setGalleryDeleted(request, params.id, false));
      },
    },
  },
});
