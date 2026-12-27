import { useEffect } from "react";
import commandSpecialCssUrl from "@/styles-command-special.css?url";
import visualAstraCssUrl from "@/styles-visual-astra.css?url";
import { createFileRoute, useHydrated, useRouterState } from "@tanstack/react-router";
import ringSpecialCssUrl from "@/styles-ring-special.css?url";
import { FinalStage } from "@/components/final-stage/final-stage";
import {
  WORLD_CORE_STYLESHEET_LINKS as WORLD_STYLESHEET_LINKS,
  CINEMATIC_STYLESHEET_LINK,
} from "@/lib/world-head";
import finalStageCssUrl from "@/styles-final-stage.css?url";
import finalStageElevationCssUrl from "@/styles-final-stage-elevation.css?url";
import finalStageCinemaCssUrl from "@/styles-final-stage-cinema.css?url";
import finalStageKiroCssUrl from "@/styles-final-stage-kiro.css?url";
import finalStageLamplightCssUrl from "@/styles-final-stage-lamplight.css?url";
import motionEditionCssUrl from "@/styles-motion-edition.css?url";
import rexonanceSagaCssUrl from "@/styles-rexonance-saga.css?url";
import stageSpecialCssUrl from "@/styles-stage-special.css?url";
import stageFinalStageCssUrl from "@/styles-stage-final-stage.css?url";
import finalStageZenithCssUrl from "@/styles-final-stage-zenith.css?url";
import { SweetWar } from "@/components/final-stage/sweet-war";
import sweetWarCssUrl from "@/styles-sweet-war.css?url";
import {
  isFinalStageRecord,
  SWEET_WAR_LOGO,
  SWEET_WAR_SIZES,
  SWEET_WAR_SRCSET,
  SWEET_WAR_STATUS,
  SWEET_WAR_TITLE,
} from "@/lib/sweet-war";

const title = `${SWEET_WAR_TITLE}｜Deception World`;
const description = `『${SWEET_WAR_TITLE}』特設サイト。${SWEET_WAR_STATUS}。`;

// Fragments are local to the browser. Always hydrate the same front page
// served for the bare URL, then follow an existing record bookmark.
function StoryEntrance() {
  const hydrated = useHydrated();
  const record = useRouterState({ select: (state) => state.location.pathname === "/final-stage" && isFinalStageRecord(state.location.hash) });
  useEffect(() => {
    if (!record) return;
    const archiveTitle = "ファイナルステージ｜Deception World";
    document.title = archiveTitle;
    return () => {
      if (document.title === archiveTitle) document.title = title;
    };
  }, [record]);
  return hydrated && record ? <FinalStage /> : <SweetWar />;
}

export const Route = createFileRoute("/final-stage")({
  component: StoryEntrance,
  head: () => ({
    meta: [
      { title },
      { name: "description", content: description },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:image", content: "/sweet-war-logo.jpg" },
      { property: "og:image:alt", content: SWEET_WAR_TITLE },
    ],
    links: [
      ...WORLD_STYLESHEET_LINKS,
      // The World's HUD face (capitals and digits only) for the page's labels.
      { rel: "stylesheet", href: rexonanceSagaCssUrl },
      { rel: "stylesheet", href: finalStageCssUrl },
      { rel: "stylesheet", href: finalStageElevationCssUrl },
      { rel: "stylesheet", href: finalStageCinemaCssUrl },
      // The 帰路 edition: the way home, drawn over the cinema's arrival.
      { rel: "stylesheet", href: finalStageKiroCssUrl },
      { rel: "stylesheet", href: motionEditionCssUrl },
      // The Lamplight edition: the station's finish, its states and one
      // signature, over the motion sheet (styles-final-stage-lamplight.css).
      { rel: "stylesheet", href: finalStageLamplightCssUrl },
      // STAGE (rx10): the third film's poster and title cards (the shared
      // special-site grammar, then this page's scenes).
      { rel: "stylesheet", href: stageSpecialCssUrl },
      { rel: "stylesheet", href: stageFinalStageCssUrl },
      // ZENITH (2026-10-21): the final cut over STAGE — layout fixes, the
      // call sequence, the end card and the bar's chapter links on
      // tablets and phones (styles-final-stage-zenith.css).
      { rel: "stylesheet", href: finalStageZenithCssUrl },
      { rel: "stylesheet", href: visualAstraCssUrl },
      { rel: "stylesheet", href: commandSpecialCssUrl },
      // The ring system on the special sites (2026-11-23): pill bar, chapter
      // rings, ring cards, springing disclosures. After every edition sheet;
      // only the cinematic skin follows it.
      { rel: "stylesheet", href: ringSpecialCssUrl },
      { rel: "stylesheet", href: sweetWarCssUrl },
      CINEMATIC_STYLESHEET_LINK,
      {
        rel: "preload",
        as: "image",
        href: SWEET_WAR_LOGO,
        imageSrcSet: SWEET_WAR_SRCSET,
        imageSizes: SWEET_WAR_SIZES,
        fetchPriority: "high",
        type: "image/webp",
      },
    ],
  }),
});
