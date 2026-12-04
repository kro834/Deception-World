import { createFileRoute } from "@tanstack/react-router";
import { methodNotAllowed } from "@/lib/method-not-allowed";

export const Route = createFileRoute("/api/gallery/config")({
  server: {
    handlers: {
      // Any other method gets 405, not the page shell.
      ANY: () => methodNotAllowed("GET"),
      GET: async () => {
        const { getGalleryConfig } = await import("@/lib/gallery.server");
        return getGalleryConfig();
      },
    },
  },
});
