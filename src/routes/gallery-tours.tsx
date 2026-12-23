import { createFileRoute } from "@tanstack/react-router";
import { PlateSheet } from "@/components/peak/plate-sheet";
import { GalleryToursPage } from "@/components/gallery-tours/tours-page";
import { normalizeTourSearch } from "@/components/gallery-tours/tour-route-search";
import { createWorldHead, WORLD_CORE_STYLESHEET_LINKS } from "@/lib/world-head";
import galleryCssUrl from "@/styles-gallery.css?url";
import toursCssUrl from "@/styles-gallery-tours.css?url";
import entranceCssUrl from "@/styles-gallery-tour-entrance.css?url";
import theatreCssUrl from "@/styles-gallery-tour-theatre.css?url";
import commandSupportCssUrl from "@/styles-command-support.css?url";
import ringGalleryCssUrl from "@/styles-ring-gallery.css?url";

export const Route = createFileRoute("/gallery-tours")({
  validateSearch: normalizeTourSearch,
  component: GalleryToursRoute,
  head: () => {
    const head = createWorldHead({
      title: "展示ツアー｜Deception World",
      description:
        "星の光、雨の動き、静かな横顔。テーマを選んで、ディセプションワールドの作品をゆっくり巡る展示ツアー。",
      stylesheetLinks: [
        ...WORLD_CORE_STYLESHEET_LINKS,
        { rel: "stylesheet", href: galleryCssUrl },
        { rel: "stylesheet", href: toursCssUrl },
        { rel: "stylesheet", href: entranceCssUrl },
        { rel: "stylesheet", href: theatreCssUrl },
        { rel: "stylesheet", href: commandSupportCssUrl },
        // The ring system on this page (2026-11-23), after every older skin.
        { rel: "stylesheet", href: ringGalleryCssUrl },
      ],
    });
    return { ...head, meta: [...(head.meta ?? []), { name: "theme-color", content: "#171614" }] };
  },
});

function GalleryToursRoute() {
  const { tour, work } = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <>
      <PlateSheet />
      <GalleryToursPage
        tourId={tour}
        workId={work}
        onSelect={(tourId, workId, replace) => {
          void navigate({ search: { tour: tourId, work: workId }, replace, resetScroll: !replace });
        }}
        onExit={() => {
          void navigate({ search: {}, resetScroll: true });
        }}
      />
    </>
  );
}
