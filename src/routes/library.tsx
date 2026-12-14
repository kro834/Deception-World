import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { importWithRetry } from "@/lib/chunk-retry.js";
import { loadWhileDocumentActive } from "@/lib/load-while-document-active";
import { createWorldHead, WORLD_CORE_STYLESHEET_LINKS } from "@/lib/world-head";
import libraryCssUrl from "@/styles-library.css?url";
import inquiryCssUrl from "@/styles-library-inquiry.css?url";
import stageLibraryCssUrl from "@/styles-stage-library.css?url";
import zenithLibraryCssUrl from "@/styles-library-zenith.css?url";
import atelierLibraryCssUrl from "@/styles-library-atelier.css?url";
import commandRecordsCssUrl from "@/styles-command-records.css?url";
import ringLibraryCssUrl from "@/styles-ring-library.css?url";
import { validateLibraryBrowseSearch } from "@/lib/library-browse-state";

function loadLibraryPage() {
  const load = () => import("@/components/library/library-route-page");
  if (typeof window === "undefined") return load();

  return loadWhileDocumentActive(window, (isLeaving) =>
    importWithRetry(load, {
      attempts: 2,
      timeoutMs: 0,
      base: import.meta.url,
      isCancelled: isLeaving,
    }),
  );
}

export const Route = createFileRoute("/library")({
  validateSearch: validateLibraryBrowseSearch,
  codeSplitGroupings: [],
  component: lazyRouteComponent(loadLibraryPage, "LibraryRoutePage"),
  head: () =>
    createWorldHead({
      title: "資料室｜Deception World",
      description:
        "人物資料、ドリームチャプター、展示とアーカイブを横断して探す資料室。しおりと最近見た資料から再訪できます。",
      stylesheetLinks: [
        ...WORLD_CORE_STYLESHEET_LINKS,
        { rel: "stylesheet", href: libraryCssUrl },
        { rel: "stylesheet", href: inquiryCssUrl },
        // STAGE: the index pages' redesign, scoped to html[data-family="library"].
        { rel: "stylesheet", href: stageLibraryCssUrl },
        // ZENITH (2026-10-21): the brush-up on top of STAGE, same scope.
        { rel: "stylesheet", href: zenithLibraryCssUrl },
        // Route-local editorial layout, after every shared index skin.
        { rel: "stylesheet", href: atelierLibraryCssUrl },
        { rel: "stylesheet", href: commandRecordsCssUrl },
        // The ring system on this page (2026-11-23), after every older skin.
        { rel: "stylesheet", href: ringLibraryCssUrl },
      ],
    }),
});
