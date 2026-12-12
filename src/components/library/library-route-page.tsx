import { getRouteApi } from "@tanstack/react-router";
import { getInquiryGuide } from "@/lib/inquiry-guides";
import { validateLibraryBrowseSearch } from "@/lib/library-browse-state";
import { LibraryPage } from "./library-page";

const route = getRouteApi("/library");

export function LibraryRoutePage() {
  // The router lays this validator's result over the raw query, so a key it
  // leaves out (`?q=[1]`, `?q=a&q=b`) would still reach the page as an array.
  const {
    guide,
    q = "",
    kind = "all",
    scope = "all",
  } = validateLibraryBrowseSearch(route.useSearch());
  const navigate = route.useNavigate();
  return (
    <LibraryPage
      guide={guide}
      query={q}
      kind={kind}
      scope={scope}
      onBrowseChange={(next, { replace = true } = {}) => {
        return navigate({
          search: (previous) => validateLibraryBrowseSearch({ ...previous, ...next }),
          hash: true,
          // A filter write keeps the fragment without revisiting its anchor.
          hashScrollIntoView: false,
          replace,
          resetScroll: false,
        });
      }}
      onGuideChange={(id) => {
        const next = getInquiryGuide(id);
        if (next || id === "")
          void Promise.resolve(
            navigate({
              search: (previous) => ({ ...previous, guide: next?.id }),
              hash: true,
              hashScrollIntoView: false,
              resetScroll: false,
            }),
          ).catch(() => undefined);
      }}
    />
  );
}
