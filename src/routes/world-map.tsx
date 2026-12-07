import { createFileRoute, useRouter } from "@tanstack/react-router";
import { WorldMap, type MapViewMode } from "@/components/world-map/world-map";
import { clipMapQuery } from "../lib/world-map-search";
import { validateMapSearch } from "@/lib/world-map-data";
import { createWorldHead, WORLD_CORE_STYLESHEET_LINKS } from "@/lib/world-head";
import css from "@/styles-world-map.css?url";
import ringArchiveCss from "@/styles-ring-archive.css?url";

type SubView = "list" | "timeline";
type MapRequest = { q?: string; kind?: string; node?: string; source?: string; view?: SubView };

const parseSubView = (value: unknown): SubView | undefined =>
  value === "list" || value === "timeline" ? value : undefined;

export const Route = createFileRoute("/world-map")({
  // Only the map view needs the graph to resolve aliases and decide which node exists.
  validateSearch: (input: Record<string, unknown>): MapRequest => {
    const { q } = input;
    // The router parses a plain numeric query parameter as a number.
    return {
      q:
        typeof q === "string"
          ? clipMapQuery(q)
          : typeof q === "number" && Number.isFinite(q)
            ? String(q)
            : undefined,
      kind: typeof input.kind === "string" ? input.kind : undefined,
      node: typeof input.node === "string" ? input.node : undefined,
      source: typeof input.source === "string" ? input.source : undefined,
      view: parseSubView(input.view),
    };
  },
  component: WorldMapRoute,
  head: () =>
    createWorldHead({
      title: "世界関係図｜Deception World",
      description: "人物、組織、形態と正史時系列を、公開記録の接続から辿る。",
      stylesheetLinks: [
        ...WORLD_CORE_STYLESHEET_LINKS,
        { rel: "stylesheet", href: css },
        // The ring system on this page (2026-11-23), after every older skin.
        { rel: "stylesheet", href: ringArchiveCss },
      ],
    }),
});

function WorldMapRoute() {
  const request = Route.useSearch();
  const search = validateMapSearch(request);
  const navigate = Route.useNavigate();
  const router = useRouter();
  const viewMode: MapViewMode = request.view ?? "map";
  return (
    <WorldMap
      {...search}
      viewMode={viewMode}
      listView={viewMode === "list"}
      onChange={(patch) => {
        if (patch.q === undefined) {
          // Re-selecting a record may refocus its details or centre the graph.
          // It is not a new visit. Keep the original short/shared URL, and
          // consult the latest history entry even between two quick taps.
          const raw = router.options.parseSearch(router.history.location.search);
          const active = validateMapSearch(raw);
          if (
            (patch.node === undefined || patch.node === active.node) &&
            (patch.kind === undefined || patch.kind === active.kind) &&
            (!("view" in patch) || patch.view === parseSubView(raw.view))
          )
            return;
        }
        void navigate({
          search: (previous) => ({
            ...validateMapSearch(previous),
            view: previous.view,
            ...patch,
          }),
          // Typing replaces the current query. A chronology shortcut also clears
          // the query, but must keep the filtered workspace as the Back destination.
          replace: patch.q !== undefined && Object.keys(patch).length === 1,
          resetScroll: false,
        });
      }}
    />
  );
}
