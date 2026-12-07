import { lazy, Suspense, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { DeferredDisplayFonts } from "@/components/deferred-display-fonts";
import { importWithRetry } from "@/lib/chunk-retry.js";
import { COMMAND_DECK_LEAD_POSTER, commandDeckArtworkSizes } from "@/lib/command-deck-poster";

import {
  endDocumentEntryOpening,
  showsOpening,
  validateCommandDeckSearch,
} from "@/lib/command-deck-mode";
import { OPENING_LOGO_FIRST, OPENING_LOGO_SIZES } from "@/lib/opening-logo";
import openingElevationCssUrl from "../styles-opening-elevation.css?url";
import openingCinemaCssUrl from "../styles-opening-cinema.css?url";
import openingRefinementCssUrl from "../styles-opening-refinement.css?url";
import openingRingCssUrl from "../styles-opening-ring.css?url";
import artworkStageCssUrl from "../styles-artwork-stage.css?url";
import commandDeckCssUrl from "../styles-command-deck.css?url";
import worksCssUrl from "../styles-command-deck-works.css?url";
import directoryCssUrl from "../styles-home-directory.css?url";
import ringHomeCssUrl from "../styles-ring-home.css?url";
import nameWordsCssUrl from "../styles-name-words.css?url";
import fontSubsetsDisplayCssUrl from "../styles-font-subsets-display.css?url";

// Start the dashboard as soon as its route resolves. React joins the same
// promise on hydration instead of starting a second turn of module requests.
const importDashboard = () => import("@/components/command-deck/command-deck");
let dashboardModule: ReturnType<typeof importDashboard> | undefined;
function loadDashboard() {
  return (dashboardModule ??= importWithRetry(importDashboard).catch((error) => {
    dashboardModule = undefined;
    throw error;
  }));
}
const CommandDeck = lazy(() => loadDashboard().then((module) => ({ default: module.CommandDeck })));
const TitleSequence = lazy(() =>
  importWithRetry(() => import("@/components/cinematic/title-sequence")).then((module) => ({
    default: module.TitleSequence,
  })),
);
const opensWith = (search: Parameters<typeof showsOpening>[0]) => showsOpening(search);

export const Route = createFileRoute("/")({
  validateSearch: validateCommandDeckSearch,
  beforeLoad: ({ search }) => {
    if (typeof document !== "undefined" && !opensWith(search))
      void loadDashboard().catch(() => undefined);
  },
  component: Home,
  head: ({ match }) =>
    opensWith(match.search)
      ? {
          links: [
            // The ice logo is the first title (the prism logo emerges from its burn
            // and is fetched by its <img> at low priority). Same srcset and sizes as
            // the <img> layers, so one candidate is fetched once.
            {
              rel: "preload",
              as: "image",
              type: "image/webp",
              href: OPENING_LOGO_FIRST.src,
              imageSrcSet: OPENING_LOGO_FIRST.srcSet,
              imageSizes: OPENING_LOGO_SIZES,
              crossOrigin: "anonymous",
              fetchPriority: "high",
            },
            {
              rel: "preload",
              as: "image",
              href: "/atmosphere-poster.jpg",
              fetchPriority: "low",
            },
            { rel: "stylesheet", href: openingRefinementCssUrl },
            // 2026-11-23: the title in the ring language (the glass rings,
            // the prism pills, the dive's rings), before the pinned tail.
            { rel: "stylesheet", href: openingRingCssUrl },
            // The World's HUD face (styles-opening-fonts.css) is already
            // supplied once by __root.tsx via siteFontLinks(true); keep the
            // title's elevation sheet then its cinema light last on this route.
            { rel: "stylesheet", href: openingElevationCssUrl },
            { rel: "stylesheet", href: openingCinemaCssUrl },
          ],
        }
      : {
          meta: [
            { title: "Deception World｜仮面ライダーサーガ" },
            {
              name: "description",
              content:
                "ディセプションワールド、夢の章、ファイナルステージ。物語、ライダー、作品を巡る。",
            },
          ],
          links: [
            // The lead image's sources are attached only to a committed img.
            // Let a cold document fetch it while the dashboard code downloads.
            // In-app returns and explicit works URLs can restore a saved poster.
            ...(typeof document === "undefined" && match.search.view !== "works"
              ? [
                  {
                    rel: "preload",
                    as: "image",
                    type: "image/webp",
                    imageSrcSet: COMMAND_DECK_LEAD_POSTER.srcSet,
                    imageSizes: commandDeckArtworkSizes(
                      COMMAND_DECK_LEAD_POSTER.width,
                      COMMAND_DECK_LEAD_POSTER.height,
                    ),
                    fetchPriority: "high" as const,
                  },
                ]
              : []),
            { rel: "stylesheet", href: nameWordsCssUrl },
            { rel: "stylesheet", href: fontSubsetsDisplayCssUrl },
            { rel: "stylesheet", href: artworkStageCssUrl },
            { rel: "stylesheet", href: commandDeckCssUrl },
            // The ring system on the dashboard (the rider orbit, round controls).
            { rel: "stylesheet", href: ringHomeCssUrl },
            { rel: "stylesheet", href: worksCssUrl },
            { rel: "stylesheet", href: directoryCssUrl },
          ],
        },
});

function HomeWorksFallback() {
  return (
    <nav className="home-works-fallback" aria-label="作品を選ぶ">
      <a href="/world">ディセプションワールド</a>
      <a href="/dream-chapter">夢の章</a>
      <a href="/final-stage">ファイナルステージ</a>
    </nav>
  );
}

function Home() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  useEffect(
    () => () => {
      endDocumentEntryOpening();
    },
    [],
  );
  return (
    <Suspense fallback={<HomeWorksFallback />}>
      {opensWith(search) ? (
        <TitleSequence />
      ) : (
        <>
          <DeferredDisplayFonts />
          <CommandDeck
            onReplay={() => {
              try {
                window.sessionStorage.setItem("dw-opening-replay", "1");
              } catch {
                // Without session storage the title already plays on every visit.
              }
              void navigate({ search: { opening: true } });
            }}
          />
        </>
      )}
    </Suspense>
  );
}
