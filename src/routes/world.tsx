import { createFileRoute } from "@tanstack/react-router";
import { WorldHome } from "@/components/world/world-home";
import { compactStylesheetGroups } from "@/lib/compact-stylesheet-groups";
import { validateInquirySearch } from "@/lib/inquiry-guides";
import {
  createWorldHead,
  PICKUP_CINEMA_STYLESHEET_LINK,
  WORLD_STYLESHEET_LINKS,
} from "@/lib/world-head";
import { WORLD_ENTER_ASSETS } from "@/lib/entry-artwork";
import { posterImage } from "@/lib/thumbnail-images";
import artworkStageCssUrl from "@/styles-artwork-stage.css?url";
import worldArtworkStageCssUrl from "@/styles-world-artwork-stage.css?url";
import worldProgrammeCssUrl from "@/styles-world-programme.css?url";
import worldProgrammeSectionsCssUrl from "@/styles-world-programme-sections.css?url";
import worldNeoCssUrl from "@/styles-world-neo.css?url";
import motionEditionCssUrl from "@/styles-motion-edition.css?url";
import otherArtworkCssUrl from "@/styles-other-artwork.css?url";
import worldRevealCssUrl from "@/styles-world-reveal.css?url";
import worldProgrammeRouteCssUrl from "@/styles-world-programme-route.css?url";
import worldScenesCssUrl from "@/styles-world-scenes.css?url";
import worldChapterCssUrl from "@/styles-world-chapters.css?url";
import worldReadingChromeCssUrl from "@/styles-world-reading-chrome.css?url";
import worldSectionChromeCssUrl from "@/styles-world-section-chrome.css?url";
import worldMirageCssUrl from "@/styles-world-mirage.css?url";
import worldRisingCssUrl from "@/styles-world-rising.css?url";
import worldReDiveCssUrl from "@/styles-world-re-dive.css?url";
import worldAnnexCssUrl from "@/styles-world-annex.css?url";
import worldRefineCssUrl from "@/styles-world-refine.css?url";
import worldExhibitionCssUrl from "@/styles-world-exhibition.css?url";
import worldPhasesCssUrl from "@/styles-world-phases.css?url";
import worldAtmosphereCssUrl from "@/styles-world-atmosphere.css?url";
import worldTranscriptCssUrl from "@/styles-world-transcript.css?url";
import stageWorldCssUrl from "@/styles-stage-world.css?url";
import worldReadingCssUrl from "@/styles-world-reading.css?url";
import worldAstraCssUrl from "@/styles-world-astra.css?url";
import worldZenithCssUrl from "@/styles-world-zenith.css?url";
import worldArchiveToolsCssUrl from "@/styles-world-archive-tools.css?url";
import worldSpecialCssUrl from "@/styles-world-special.css?url";
import tabletWorldCssUrl from "@/styles-tablet-world.css?url";
import commandDirectoryCssUrl from "@/styles-command-directory.css?url";
import ringWorldCssUrl from "@/styles-ring-world.css?url";
import worldWallCssUrl from "@/styles-world-wall.css?url";
import turnCardCssUrl from "@/styles-turn-card.css?url";
import { WORLD_ANNEX_EARLY_INPUT_SCRIPT } from "@/components/world/world-annex-early-input";
import { MIRAGE_BOOT_GATE_SCRIPT } from "@/lib/mirage-boot-gate";

export const Route = createFileRoute("/world")({
  validateSearch: validateInquirySearch,
  component: WorldHome,
  head: () => {
    const poster = posterImage(WORLD_ENTER_ASSETS[0]);
    const head = createWorldHead({
      title: "Deception World｜仮面ライダーサーガ",
      description:
        "六人の最上位管理人と八人のライダーが交差する、劇場版第二作『Deception World』公式記録サイト。",
      image: "/deception-world-poster.jpeg",
      stylesheetLinks: [
        ...WORLD_STYLESHEET_LINKS,
        { rel: "stylesheet", href: worldProgrammeCssUrl },
        { rel: "stylesheet", href: worldProgrammeSectionsCssUrl },
        { rel: "stylesheet", href: worldNeoCssUrl },
        { rel: "stylesheet", href: motionEditionCssUrl },
        { rel: "stylesheet", href: otherArtworkCssUrl },
        { rel: "stylesheet", href: worldRevealCssUrl },
        { rel: "stylesheet", href: worldRisingCssUrl },
        { rel: "stylesheet", href: worldReDiveCssUrl },
        { rel: "stylesheet", href: worldAnnexCssUrl },
        PICKUP_CINEMA_STYLESHEET_LINK,
        { rel: "stylesheet", href: worldRefineCssUrl },
        { rel: "stylesheet", href: worldExhibitionCssUrl },
        // Each chapter its own colour and air (hero, story, riders, records,
        // annex, finale), ahead of the last sheet.
        { rel: "stylesheet", href: worldPhasesCssUrl },
        { rel: "stylesheet", href: worldAtmosphereCssUrl },
        { rel: "stylesheet", href: worldTranscriptCssUrl },
        // STAGE: the chapters as lit scenes, ahead of the last sheet.
        { rel: "stylesheet", href: stageWorldCssUrl },
        { rel: "stylesheet", href: worldReadingCssUrl },
        // ZENITH: the key visual's light on the title stage and the chapter
        // breaks, the annex's rhythm; after the stage sheets, before Mirage.
        { rel: "stylesheet", href: worldZenithCssUrl },
        { rel: "stylesheet", href: worldArchiveToolsCssUrl },
        // SPECIAL: the special sites' grammar told by the layout (the chapter
        // map, slates, dot rail, plates, doors), after zenith and the archive
        // tools, before the HUD face.
        { rel: "stylesheet", href: worldSpecialCssUrl },
        { rel: "stylesheet", href: tabletWorldCssUrl },
        { rel: "stylesheet", href: worldAstraCssUrl },
        // Section-scoped command material outranks the final Mirage sheet.
        { rel: "stylesheet", href: commandDirectoryCssUrl },
        // The ring system on the World (the rider ring around the portrait):
        // its own elements and tokens, ahead of the last sheet.
        { rel: "stylesheet", href: ringWorldCssUrl },
        // The cast turn (owner 2026-12-03, 手首で裏返す): the ring's second side.
        { rel: "stylesheet", href: turnCardCssUrl },
        { rel: "stylesheet", href: worldMirageCssUrl },
        { rel: "stylesheet", href: artworkStageCssUrl },
        { rel: "stylesheet", href: worldArtworkStageCssUrl },
        // The wall (2026-12-23): the page as pictures edge to edge that build
        // while the reader scrolls (src/lib/world-assembly.ts). Last.
        { rel: "stylesheet", href: worldWallCssUrl },
      ],
    });
    return {
      ...head,
      // Runs while the HTML is parsed, before the first paint of the boot.
      scripts: [{ children: MIRAGE_BOOT_GATE_SCRIPT }, { children: WORLD_ANNEX_EARLY_INPUT_SCRIPT }],
      links: [
        ...compactStylesheetGroups(head.links, [
          // Keep the shared motion and pickup sheets in their original
          // positions, with the same URLs used by the other routes.
          {
            href: worldProgrammeRouteCssUrl,
            members: [worldProgrammeCssUrl, worldProgrammeSectionsCssUrl, worldNeoCssUrl],
          },
          {
            href: worldScenesCssUrl,
            members: [
              otherArtworkCssUrl,
              worldRevealCssUrl,
              worldRisingCssUrl,
              worldReDiveCssUrl,
              worldAnnexCssUrl,
            ],
          },
          {
            // Small, contiguous bundles reduce trips without making the
            // stage and Mirage wait for one large stylesheet.
            href: worldChapterCssUrl,
            members: [
              worldRefineCssUrl,
              worldExhibitionCssUrl,
              worldPhasesCssUrl,
              worldAtmosphereCssUrl,
              worldTranscriptCssUrl,
            ],
          },
          {
            href: worldReadingChromeCssUrl,
            members: [worldReadingCssUrl, worldZenithCssUrl, worldArchiveToolsCssUrl],
          },
          {
            href: worldSectionChromeCssUrl,
            members: [
              worldSpecialCssUrl,
              tabletWorldCssUrl,
              worldAstraCssUrl,
              commandDirectoryCssUrl,
              ringWorldCssUrl,
              turnCardCssUrl,
            ],
          },
        ]),
        {
          rel: "preload",
          as: "image",
          type: "image/webp",
          href: poster.src,
          imageSrcSet: poster.srcSet,
          imageSizes: poster.sizes,
          fetchPriority: "high",
        },
      ],
    };
  },
});
