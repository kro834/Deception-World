import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from "react";
import { useRouterState } from "@tanstack/react-router";
import { importWithRetry } from "@/lib/chunk-retry.js";
import { guardedHref } from "@/lib/guarded-href";
import { showsOpening, validateCommandDeckSearch } from "@/lib/command-deck-mode";
import { OptionalPartBoundary } from "@/components/optional-part-boundary";
import { LoadGateContext, type GoOptions, type LoadGateApi } from "./load-gate-context";

type RuntimeProps = {
  register: (api: LoadGateApi) => () => void;
};

let pendingModule: Promise<ComponentType<RuntimeProps>> | undefined;
function importRuntime() {
  if (!pendingModule) {
    pendingModule = importWithRetry(() => import("./load-gate"))
      .then((module) => {
        const component = module.LoadGateRuntime ??
          (Object.values(module as Record<string, unknown>).find(
            (candidate): candidate is { LoadGateRuntime: unknown } =>
              !!candidate && typeof candidate === "object" && "LoadGateRuntime" in candidate,
          ))?.LoadGateRuntime;
        if (!component || typeof component !== "function") throw new Error("Navigation runtime is unavailable");
        return component as ComponentType<RuntimeProps>;
      })
      .catch((error: unknown) => {
        pendingModule = undefined;
        throw error;
      });
  }
  return pendingModule;
}

export function LoadGateProvider({ children }: { children: ReactNode }) {
  const eager = useRouterState({
    select: ({ location }) =>
      location.pathname !== "/" ||
      showsOpening(validateCommandDeckSearch(location.search)),
  });
  const [Runtime, setRuntime] = useState<ComponentType<RuntimeProps> | null>(null);
  const runtime = useRef<LoadGateApi | null>(null);
  const waiters = useRef(new Set<(ok: boolean) => void>());
  const mounted = useRef(true);
  const navigation = useRef(0);

  const finish = useCallback((ok: boolean) => {
    for (const resolve of waiters.current) resolve(ok);
    waiters.current.clear();
  }, []);
  const unavailable = useCallback(() => {
    runtime.current = null;
    finish(false);
  }, [finish]);

  const register = useCallback((api: LoadGateApi) => {
    runtime.current = api;
    finish(true);
    return () => {
      if (runtime.current === api) runtime.current = null;
    };
  }, [finish]);

  const prepare = useCallback((): true | Promise<boolean> => {
    if (runtime.current) return true;
    if (!mounted.current || typeof window === "undefined") return Promise.resolve(false);
    return new Promise((resolve) => {
      const done = (ok: boolean) => {
        window.clearTimeout(timeout);
        waiters.current.delete(done);
        resolve(ok);
      };
      // An unavailable decoration runtime must not strand an ordinary link.
      const timeout = window.setTimeout(() => done(false), 1500);
      waiters.current.add(done);
      void importRuntime().then((Part) => {
        if (mounted.current) setRuntime(() => Part);
      }, unavailable);
    });
  }, [unavailable]);

  useEffect(() => {
    mounted.current = true;
    const cancelNavigation = () => { navigation.current += 1; };
    window.addEventListener("popstate", cancelNavigation);
    window.addEventListener("pagehide", cancelNavigation);
    document.addEventListener("deception-world:cancel-route-transition", cancelNavigation);
    return () => {
      mounted.current = false;
      cancelNavigation();
      window.removeEventListener("popstate", cancelNavigation);
      window.removeEventListener("pagehide", cancelNavigation);
      document.removeEventListener("deception-world:cancel-route-transition", cancelNavigation);
      finish(false);
    };
  }, [finish]);

  useEffect(() => {
    if (eager) void prepare();
  }, [eager, prepare]);

  const go = useCallback(async (opts: GoOptions) => {
    const currentHref = window.location.href;
    const request = ++navigation.current;
    const stillCurrent = () =>
      mounted.current && request === navigation.current && window.location.href === currentHref;
    if (runtime.current || await prepare()) {
      if (!stillCurrent()) return;
      if (runtime.current) return runtime.current.go(opts);
    }
    if (stillCurrent()) {
      window.location.assign(guardedHref(opts.to, opts.hash, opts.search));
    }
  }, [prepare]);

  const api = useMemo<LoadGateApi>(() => ({
    go,
    prepare,
    beginOpeningHandoff: (source) => runtime.current?.beginOpeningHandoff(source) ?? false,
    notifyOpeningDestination: (destination) => runtime.current?.notifyOpeningDestination(destination),
  }), [go, prepare]);

  return (
    <LoadGateContext.Provider value={api}>
      {children}
      {Runtime && (
        <OptionalPartBoundary>
          <Runtime register={register} />
        </OptionalPartBoundary>
      )}
    </LoadGateContext.Provider>
  );
}
