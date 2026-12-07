import { createServerFn } from "@tanstack/react-start";

// A browser can keep a rejected dependency in its module map for the entire
// document. An explicit retry can still read the same public index over HTTP.
export const recoverSearchCatalogue = createServerFn({ method: "GET" }).handler(async () => {
  const { SEARCH_DOCUMENTS } = await import("./search-data");
  return SEARCH_DOCUMENTS;
});
