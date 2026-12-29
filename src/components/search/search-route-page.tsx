import { getRouteApi } from "@tanstack/react-router";
import { SearchPage } from "./search-page";

const route = getRouteApi("/search");

export function SearchRoutePage() {
  const { q = "", category = "all", shown = 24 } = route.useSearch();
  const navigate = route.useNavigate();
  return (
    <SearchPage
      query={q}
      category={category}
      shown={shown}
      onQueryChange={(query, clearCategory) => {
        void navigate({
          search: (previous) => ({
            ...previous,
            q: query || undefined,
            category: clearCategory ? undefined : previous.category,
            shown: undefined,
          }),
          replace: true,
          resetScroll: false,
        });
      }}
      onCategoryChange={(next, query) => {
        void navigate({
          search: (previous) => ({
            ...previous,
            q: query === undefined ? previous.q : query || undefined,
            category: next === "all" ? undefined : next,
            shown: undefined,
          }),
          replace: true,
          resetScroll: false,
        });
      }}
      onShownChange={(next, query) => {
        void navigate({
          search: (previous) => ({ ...previous, q: query || undefined, shown: next }),
          replace: true,
          resetScroll: false,
        });
      }}
    />
  );
}
