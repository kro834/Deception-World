import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "@/lib/method-not-allowed";

export const Route = createFileRoute("/api/gallery/upload")({
  server: {
    handlers: {
      GET: () => methodNotAllowed("POST"),
      POST: async ({ request }) => {
        const { galleryRoute } = await import("@/lib/gallery.server");
        const { initGalleryUpload } = await import("@/lib/gallery-upload.server");
        return galleryRoute(() => initGalleryUpload(request));
      },
    },
  },
});
