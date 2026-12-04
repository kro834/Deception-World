import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "@/lib/method-not-allowed";

export const Route = createFileRoute("/api/gallery/$id")({
  server: {
    handlers: {
      GET: () => methodNotAllowed("DELETE"),
      DELETE: async ({ request, params }) => {
        const { galleryRoute, setGalleryDeleted } = await import("@/lib/gallery.server");
        return galleryRoute(() => setGalleryDeleted(request, params.id, true));
      },
    },
  },
});
