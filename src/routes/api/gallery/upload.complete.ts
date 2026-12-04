import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "@/lib/method-not-allowed";

export const Route = createFileRoute("/api/gallery/upload/complete")({
  server: {
    handlers: {
      // Any other method gets 405, not the page shell.
      ANY: () => methodNotAllowed("POST"),
      GET: () => methodNotAllowed("POST"),
      POST: async ({ request }) => {
        const { galleryRoute } = await import("@/lib/gallery.server");
        const { completeGalleryUpload } = await import("@/lib/gallery-upload.server");
        return galleryRoute(() => completeGalleryUpload(request));
      },
    },
  },
});
