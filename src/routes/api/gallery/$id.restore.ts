import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "@/lib/method-not-allowed";

export const Route = createFileRoute("/api/gallery/$id/restore")({
  server: {
    handlers: {
      GET: () => methodNotAllowed("POST"),
      POST: async ({ request, params }) => {
        const { galleryRoute, setGalleryDeleted } = await import("@/lib/gallery.server");
        return galleryRoute(() => setGalleryDeleted(request, params.id, false));
      },
    },
  },
});
