import { createFileRoute } from "@tanstack/react-router";
import galleryWorldCssUrl from "@/styles-world-gallery.css?url";
import { GalleryPage } from "@/components/gallery/gallery-page";
import { createWorldHead, WORLD_SHARED_FINISH_LINKS } from "@/lib/world-head";
import galleryFoundationCssUrl from "@/styles-gallery-foundation.css?url";
import galleryFinishCssUrl from "@/styles-gallery-finish.css?url";
import galleryCssUrl from "@/styles-gallery.css?url";
import artworkStageCss from "@/styles-artwork-stage.css?url";
import galleryStageCssUrl from "@/styles-gallery-stage.css?url";
import ringGalleryCssUrl from "@/styles-ring-gallery.css?url";
import discussionStyles from "@/styles-discussion.css?url";
import { GALLERY_HERO_PRELOAD_SCRIPT } from "@/components/gallery/gallery-hero-preload";
import { GALLERY_CURTAIN_STICKERS } from "@/components/gallery/gallery-curtain-stickers";

export const Route = createFileRoute("/gallery")({
  component: GalleryPage,
  head: () => {
    const head = createWorldHead({
      title: "ギャラリー｜Deception World",
      description: "戦いの一瞬から静かな横顔まで、ディセプションワールドのビジュアルを巡る展示室。",
      stylesheetLinks: [
        { rel: "stylesheet", href: galleryWorldCssUrl },
        ...WORLD_SHARED_FINISH_LINKS,
        { rel: "stylesheet", href: galleryCssUrl },
        { rel: "stylesheet", href: galleryFoundationCssUrl },
        { rel: "stylesheet", href: galleryFinishCssUrl },
        { rel: "stylesheet", href: artworkStageCss },
        { rel: "stylesheet", href: galleryStageCssUrl },
        { rel: "stylesheet", href: ringGalleryCssUrl },
        { rel: "stylesheet", href: discussionStyles },
      ],
    });
    return {
      ...head,
      // The preload decision belongs to the HTML parser. A client navigation
      // can render its image immediately and must not put the catalogue in the
      // shared router bundle just to construct this script.
      scripts: import.meta.env.SSR ? [{ children: GALLERY_HERO_PRELOAD_SCRIPT }] : [],
      meta: [...(head.meta ?? []), { name: "theme-color", content: "#07080c" }],
      links: [
        ...(head.links ?? []),
        // A direct visit opens on the curtain: its stickers load with the page.
        ...GALLERY_CURTAIN_STICKERS.map((href) => ({
          rel: "preload",
          as: "image",
          type: "image/webp",
          href,
        })),
      ],
    };
  },
});
