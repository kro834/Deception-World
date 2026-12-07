import { createFileRoute, lazyRouteComponent } from "@tanstack/react-router";
import { validateSearchState } from "@/components/search/search-state";
import { importWithRetry } from "@/lib/chunk-retry.js";
import { loadWhileDocumentActive } from "@/lib/load-while-document-active";
import { createWorldHead, WORLD_CORE_STYLESHEET_LINKS } from "@/lib/world-head";
import searchCssUrl from "@/styles-search.css?url";
import ringLibraryCssUrl from "@/styles-ring-library.css?url";

function loadSearchPage() {
  const load = () => import("@/components/search/search-route-page");
  if (typeof window === "undefined") return load();

  // WebKit can cancel the lazy import while Back is still navigating. Do not
  // pass that departure to the router's missing-module reload path.
  return loadWhileDocumentActive(window, (isLeaving) =>
    importWithRetry(load, {
      attempts: 2,
      timeoutMs: 0,
      base: import.meta.url,
      isCancelled: isLeaving,
    }),
  );
}

export const Route = createFileRoute("/search")({
  validateSearch: validateSearchState,
  codeSplitGroupings: [],
  component: lazyRouteComponent(loadSearchPage, "SearchRoutePage"),
  head: () =>
    createWorldHead({
      title: "資料検索｜Deception World",
      description:
        "人物、ライダー、物語、世界設定を横断して、ディセプションワールドの公開資料を探す。",
      stylesheetLinks: [
        ...WORLD_CORE_STYLESHEET_LINKS,
        { rel: "stylesheet", href: searchCssUrl },
        // The ring system on this page (2026-11-23), after every older skin.
        { rel: "stylesheet", href: ringLibraryCssUrl },
      ],
    }),
});
