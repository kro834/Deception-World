// 言葉の覗き穴: the only piece in the shell. It hands the marked names the
// site's navigation and loads the host only once a page has a marked name.
import { lazy, Suspense, useEffect, useSyncExternalStore, type ReactNode } from "react";
import { useLoadGate } from "@/components/load-gate";
import {
  getServerWordPortalWanted,
  getWordPortalWanted,
  setWordPortalGo,
  subscribeWordPortal,
  wantWordPortal,
} from "@/lib/word-portal-store";

const None = (): ReactNode => null;
const LazyHost = lazy(() =>
  import("./word-portal-host")
    .then((module): { default: () => ReactNode } => ({ default: module.WordPortalHost }))
    // A failed chunk leaves the names as plain links (they still go).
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
