import {
  createContext,
  useEffect,
  useLayoutEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { useRouter, useRouterState } from "@tanstack/react-router";
import { showsOpening, validateCommandDeckSearch } from "@/lib/command-deck-mode";
import { importWithRetry } from "@/lib/chunk-retry.js";
import { createNavigationStart } from "@/lib/shared-navigation-start";
import { LoadGateContext, useLoadGate } from "./shared-navigation-context";
import { OptionalPartBoundary } from "./optional-part-boundary";

type Controller = typeof import("./load-gate-controller");
type Start = ReturnType<typeof createNavigationStart>;

// Keep the context value stable. Updating it when the controller arrives
// also invalidates unrelated Suspense boundaries that still contain server
// HTML. A reader may already have focus inside one of those chapters.
function createEntry() {
  let request: Promise<Controller | null> | undefined;
  let controller: Controller | null | undefined;
  const listeners = new Set<() => void>();
  function load() {
    if (!request) {
      request = importWithRetry(() => import("./load-gate-controller"), {
        attempts: 2,
        timeoutMs: 1800,
      }).catch(() => null);
      void request.then((module) => {
        controller = module;
        listeners.forEach((notify) => notify());
      });
    }
    return request;
  }
  return {
    load,
    read: () => controller,
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => { listeners.delete(notify); };
    },
    prepare(to: string) {
      if (controller) return controller.prepareEntry(to);
      const preparation = load().then((module) => module?.prepareEntry(to)).catch(() => undefined);
      return to === "/far-from-saga" ? preparation : null;
    },
  };
}

export type NavigationEntry = ReturnType<typeof createEntry>;
export const EntryContext = createContext<NavigationEntry | null>(null);

function Connect({ start }: { start: Start }) {
  const api = useLoadGate();
  useLayoutEffect(() => start.connect(api), [api, start]);
  return null;
}

// Neither the server-rendered links nor the route components themselves
// depend on this import. Even a persistent failure can open a new document
// without failing its hydration and triggering another router reload.
export function LoadGateProvider({ children }: { children: ReactNode }) {
  const router = useRouter();
  const needsController = useRouterState({
    select: ({ location }) =>
      location.pathname !== "/" ||
      showsOpening(validateCommandDeckSearch(location.search)),
  });
  const [entry] = useState(createEntry);
  const { load } = entry;
  const controller = useSyncExternalStore(entry.subscribe, entry.read, () => undefined);
  const [pending, setPending] = useState(false);
  const [start] = useState(() => createNavigationStart(load, setPending));

  useEffect(() => {
    if (controller === null) return start.connect(null);
    if (controller) return;
    if (needsController) {
      void load();
      return;
    }
    const intent = (event: Event) => {
      if (event.target instanceof Element && event.target.closest('a[href^="/"]')) void load();
    };
    document.addEventListener("focusin", intent);
    document.addEventListener("pointerdown", intent, true);
    return () => {
      document.removeEventListener("focusin", intent);
      document.removeEventListener("pointerdown", intent, true);
    };
  }, [controller, load, needsController, start]);

  useEffect(() => {
    const stop = router.history.subscribe(start.cancel);
    document.addEventListener("deception-world:cancel-route-transition", start.cancel);
    window.addEventListener("pagehide", start.cancel);
    return () => {
      stop();
      document.removeEventListener("deception-world:cancel-route-transition", start.cancel);
      window.removeEventListener("pagehide", start.cancel);
      start.cancel();
    };
  }, [router, start]);

  const Gate = controller?.LoadGateProvider;
  return (
    <LoadGateContext.Provider value={start.api}>
      <EntryContext.Provider value={entry}>{children}</EntryContext.Provider>
      {pending && (
        <aside className="route-load-pending" role="status" aria-live="polite">
          ページを読み込んでいます…
        </aside>
      )}
      {Gate && (
        <OptionalPartBoundary>
          <Gate>
            <Connect start={start} />
          </Gate>
        </OptionalPartBoundary>
      )}
    </LoadGateContext.Provider>
  );
}
