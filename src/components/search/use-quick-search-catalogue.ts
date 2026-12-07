import { useEffect, useRef, useState } from "react";
import { importWithRetry } from "@/lib/chunk-retry.js";
import type { SearchDocument } from "./search-engine";

const importCatalogue = () => import("./search-data");
const importRecovery = () => import("./recover-search-catalogue");
const retryOptions = { attempts: 2, delays: [0], timeoutMs: 0, base: import.meta.url } as const;
type Catalogue = readonly SearchDocument[];
let ready: Catalogue | null = null;
let loading: Promise<Catalogue> | null = null;

async function readCatalogue(allowRecovery: boolean): Promise<Catalogue> {
  try {
    const module = await importWithRetry(importCatalogue, retryOptions);
    if (Array.isArray(module.SEARCH_DOCUMENTS)) return module.SEARCH_DOCUMENTS;
    throw new Error("Search catalogue unavailable");
  } catch (error) {
    if (!allowRecovery) throw error;
    const { recoverSearchCatalogue } = await importWithRetry(importRecovery, retryOptions);
    const documents = await recoverSearchCatalogue();
    // A captive portal can answer a successful GET with its own HTML page.
    if (!Array.isArray(documents)) throw new Error("Search catalogue unavailable");
    return documents;
  }
}

function loadCatalogue(allowRecovery: boolean) {
  if (ready) return Promise.resolve(ready);
  loading ??= readCatalogue(allowRecovery)
    .then((documents) => {
      ready = documents;
      return documents;
    })
    .finally(() => {
      loading = null;
    });
  return loading;
}

/** A character typed while the dialog is loading can start the shared request. */
export function warmQuickSearchCatalogue() {
  void loadCatalogue(false).catch(() => undefined);
}

/** The empty palette, history and page shortcuts work before any archive is fetched. */
export function useQuickSearchCatalogue(needed: boolean) {
  const [documents, setDocuments] = useState<Catalogue | null>(ready);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const previousAttempt = useRef(0);
  useEffect(() => {
    if (!needed || documents) return;
    let current = true;
    setFailed(false);
    const explicitRetry = attempt !== previousAttempt.current;
    previousAttempt.current = attempt;
    loadCatalogue(explicitRetry).then(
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
