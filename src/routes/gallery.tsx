import { createFileRoute } from "@tanstack/react-router";
import { GalleryPage } from "@/components/gallery/gallery-page";
import { createWorldHead, WORLD_CORE_STYLESHEET_LINKS } from "@/lib/world-head";
import gallerySelectionMotionCssUrl from "@/styles-gallery-selection-motion.css?url";
import artworkStageCss from "@/styles-artwork-stage.css?url";
import galleryArtworkStageCss from "@/styles-gallery-artwork-stage.css?url";
import galleryCssUrl from "@/styles-gallery.css?url";
import gallerySearchCssUrl from "@/styles-gallery-search.css?url";
import galleryDisplayCssUrl from "@/styles-gallery-display.css?url";
import gallerySharingCssUrl from "@/styles-gallery-sharing.css?url";
import galleryShuffleCssUrl from "@/styles-gallery-shuffle.css?url";
import galleryImageFallbackCssUrl from "@/styles-gallery-image-fallback.css?url";
import exhibitionStudioCssUrl from "@/styles-exhibition-studio.css?url";
import galleryRefinementCssUrl from "@/styles-gallery-refinement.css?url";
import galleryPresentCssUrl from "@/styles-gallery-present.css?url";
import galleryCurationCssUrl from "@/styles-gallery-curation.css?url";
import galleryControlsPolishCssUrl from "@/styles-gallery-controls-polish.css?url";
import tabletGalleryCssUrl from "@/styles-tablet-gallery.css?url";
import commandGalleryCssUrl from "@/styles-command-gallery.css?url";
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
        ...WORLD_CORE_STYLESHEET_LINKS,
        { rel: "stylesheet", href: galleryCssUrl },
        { rel: "stylesheet", href: gallerySearchCssUrl },
        { rel: "stylesheet", href: galleryDisplayCssUrl },
        { rel: "stylesheet", href: gallerySharingCssUrl },
        { rel: "stylesheet", href: galleryShuffleCssUrl },
        { rel: "stylesheet", href: galleryImageFallbackCssUrl },
        { rel: "stylesheet", href: exhibitionStudioCssUrl },
        { rel: "stylesheet", href: galleryRefinementCssUrl },
        { rel: "stylesheet", href: tabletGalleryCssUrl },
        { rel: "stylesheet", href: galleryCurationCssUrl },
        { rel: "stylesheet", href: galleryControlsPolishCssUrl },
        { rel: "stylesheet", href: gallerySelectionMotionCssUrl },
        { rel: "stylesheet", href: galleryPresentCssUrl },
        { rel: "stylesheet", href: artworkStageCss },
        { rel: "stylesheet", href: galleryArtworkStageCss },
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
        { rel: "stylesheet", href: commandGalleryCssUrl },
        // The ring system on this page (2026-11-23), after every older skin.
        { rel: "stylesheet", href: ringGalleryCssUrl },
        { rel: "stylesheet", href: discussionStyles },
      ],
    };
  },
});
