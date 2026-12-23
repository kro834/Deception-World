import { lazy, Suspense, useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { loadDashboard } from "@/components/command-deck/command-deck-loader";
import { HomeSideMenu } from "@/components/command-deck/home-side-menu";
import { serverDashboard } from "@/components/command-deck/command-deck-ssr";
import { DeferredDisplayFonts } from "@/components/site-display-fonts";
import { importWithRetry } from "@/lib/chunk-retry.js";
import { COMMAND_DECK_LEAD_POSTER, commandDeckArtworkSizes } from "@/lib/command-deck-poster";

import {
  endDocumentEntryOpening,
  RETURNING_WORLD_ENTRY_SCRIPT,
  showsOpening,
  validateCommandDeckSearch,
} from "@/lib/command-deck-mode";
import { OPENING_LOGO_FIRST, OPENING_LOGO_SIZES } from "@/lib/opening-logo";
import openingElevationCssUrl from "../styles-opening-elevation.css?url";
import openingCinemaCssUrl from "../styles-opening-cinema.css?url";
import openingRefinementCssUrl from "../styles-opening-refinement.css?url";
import openingRingCssUrl from "../styles-opening-ring.css?url";
import artworkStageCssUrl from "../styles-artwork-stage.css?url";
import dashboardCssUrl from "../styles-command-deck-route.css?url";
import nameWordsCssUrl from "../styles-name-words.css?url";
import fontSubsetsDisplayCssUrl from "../styles-font-subsets-display.css?url";

const CommandDeck = serverDashboard?.CommandDeck ??
  lazy(() => loadDashboard().then((module) => ({ default: module.CommandDeck })));
const TitleSequence = lazy(() =>
  importWithRetry(() => import("@/components/cinematic/title-sequence")).then((module) => ({
    default: module.TitleSequence,
  })),
);
const opensWith = (search: Parameters<typeof showsOpening>[0]) => showsOpening(search);

export const Route = createFileRoute("/")({
  validateSearch: validateCommandDeckSearch,
  beforeLoad: ({ search, preload }) => {
    if (typeof document === "undefined" || preload || opensWith(search)) return;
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
          scripts: [{ children: RETURNING_WORLD_ENTRY_SCRIPT }],
          meta: [
            { title: "Deception World｜仮面ライダーサーガ" },
            {
              name: "description",
              content:
                "ディセプションワールド、ドリームチャプター、ファイナルステージ。物語、ライダー、作品を巡る。",
            },
          ],
          links: [
            // The document lead uses these exact candidates before hydration.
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
                    // Below the stylesheets: the first paint waits for them.
                    fetchPriority: "low" as const,
                  },
                ]
              : []),
            { rel: "stylesheet", href: nameWordsCssUrl },
            { rel: "stylesheet", href: fontSubsetsDisplayCssUrl },
            { rel: "stylesheet", href: artworkStageCssUrl },
            { rel: "stylesheet", href: dashboardCssUrl },
          ],
        },
});

function HomeWorksFallback() {
  return (
    <nav className="home-works-fallback" aria-label="作品を選ぶ">
      <a href="/world">ディセプションワールド</a>
      <a href="/dream-chapter">ドリームチャプター</a>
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
        <Dashboard
          documentLead={search.view !== "works"}
          onReplay={() => {
            try {
              window.sessionStorage.setItem("dw-opening-replay", "1");
            } catch {
              // Without session storage the title already plays on every visit.
            }
            void navigate({ search: { opening: true } });
          }}
        />
      )}
    </Suspense>
  );
}

// Owner (2026-12-17, O3): the dashboard carries the site's side menu. It
// mounts with the dashboard only, so the opening before it is untouched, and
// its code follows the dashboard's first paint (home-side-menu.tsx).
function Dashboard({ documentLead, onReplay }: { documentLead: boolean; onReplay: () => void }) {
  return (
    <>
      <DeferredDisplayFonts />
      <HomeSideMenu>
        {(menuTrigger) => (
          <CommandDeck documentLead={documentLead} onReplay={onReplay} menuTrigger={menuTrigger} />
        )}
      </HomeSideMenu>
    </>
  );
}
