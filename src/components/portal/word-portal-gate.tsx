// 言葉の覗き穴: the only piece in the shell. It hands the marked names the
// site's navigation and loads the host only once a page has a marked name.
import { lazy, Suspense, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { useLoadGate } from "@/components/shared-navigation-context";
import { importWithRetry } from "@/lib/chunk-retry.js";
import {
  getServerWordPortalWanted,
  getWordPortalWanted,
  setWordPortalGo,
  subscribeWordPortal,
  wantWordPortal,
} from "@/lib/word-portal-store";

const None = (): ReactNode => null;
const LazyHost = lazy(() =>
  // Retried like the shell's other optional parts (a dropped fetch would
  // otherwise leave the session without windows); while it loads, and if it
  // never does, the names stay plain links (they still go).
  importWithRetry(() => import("./word-portal-host"))
    .then((module): { default: () => ReactNode } => ({ default: module.WordPortalHost }))
    .catch(() => ({ default: None })),
);

export function WordPortalGate() {
  const { go } = useLoadGate();
  const wanted = useSyncExternalStore(
    subscribeWordPortal,
    getWordPortalWanted,
    getServerWordPortalWanted,
  );
  useEffect(() => {
    setWordPortalGo(go);
    return () => setWordPortalGo(null);
  }, [go]);
  useEffect(() => {
    // Names server-rendered into a part that has not hydrated yet.
    if (document.querySelector(".wp-term")) wantWordPortal();
  }, []);
  return wanted ? (
    <Suspense fallback={null}>
      <LazyHost />
    </Suspense>
  ) : null;
}
