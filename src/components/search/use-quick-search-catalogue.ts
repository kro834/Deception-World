import { useEffect, useState } from "react";
import { importWithRetry } from "@/lib/chunk-retry.js";
import type { SearchDocument } from "./search-engine";

const importCatalogue = () => import("./search-data");
type Catalogue = readonly SearchDocument[];
let ready: Catalogue | null = null;
let loading: Promise<Catalogue> | null = null;

function loadCatalogue() {
  if (ready) return Promise.resolve(ready);
  loading ??= importWithRetry(importCatalogue, { attempts: 2, delays: [0], timeoutMs: 0 })
    .then((module) => {
      // A failed child chunk can be retried by URL without reloading its parent module.
      if (!Array.isArray(module.SEARCH_DOCUMENTS)) throw new Error("Search catalogue unavailable");
      ready = module.SEARCH_DOCUMENTS;
      return module.SEARCH_DOCUMENTS;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

/** The empty palette, history and page shortcuts work before any archive is fetched. */
export function useQuickSearchCatalogue(needed: boolean) {
  const [documents, setDocuments] = useState<Catalogue | null>(ready);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!needed || documents) return;
    let current = true;
    setFailed(false);
    loadCatalogue().then(
      (items) => {
        if (current) setDocuments(items);
      },
      () => {
        if (current) setFailed(true);
      },
    );
    return () => {
      current = false;
    };
  }, [attempt, documents, needed]);
  const retry = () => {
    setFailed(false);
    setAttempt((previous) => previous + 1);
  };
  return { documents, failed, retry };
}
