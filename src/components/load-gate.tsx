import {
  useCallback,
  useContext,
  useEffect,
  useRef,
  useSyncExternalStore,
  type RefObject,
  type CSSProperties,
  type MouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from "react";
import { useRouter } from "@tanstack/react-router";
import { guardedHref, type GuardedSearch } from "@/lib/guarded-href";
import { assetsWarmed, isConstrainedConnection, preloadAssets } from "@/lib/asset-loader";
import { EntryContext, type NavigationEntry } from "./shared-navigation-shell";
import { useLoadGate } from "./shared-navigation-context";
export { useLoadGate } from "./shared-navigation-context";
export { LoadGateProvider } from "./shared-navigation-shell";

type NavigationLinkProps = {
  to: string;
  hash?: string;
  search?: GuardedSearch;
  assets: readonly string[];
  transition?: "dream";
  className?: string;
  style?: CSSProperties;
  beforeNavigate?: () => void;
  children?: ReactNode;
  "aria-label"?: string;
  "aria-current"?: "page";
};

function ObserveEntry({
  entry,
  to,
  anchor,
}: {
  entry: NavigationEntry;
  to: string;
  anchor: RefObject<HTMLAnchorElement | null>;
}) {
  const controller = useSyncExternalStore(entry.subscribe, entry.read, () => undefined);
  const Observers = controller?.EntryObservers;
  return Observers ? <Observers anchor={anchor} to={to} /> : null;
}

export function GuardedLink({
  to,
  hash,
  search,
  assets,
  transition,
  className,
  style,
  beforeNavigate,
  children,
  ...rest
}: NavigationLinkProps) {
  const { go } = useLoadGate();
  const entry = useContext(EntryContext);
  const anchor = useRef<HTMLAnchorElement>(null);
  const router = useRouter();
  const preloadedRoute = useRef<string | null>(null);
  const preloadedAssetKey = useRef<string | null>(null);
  const href = guardedHref(to, hash, search);

  const preloadedAssetPriority = useRef<"low" | "high" | null>(null);
  const hoverTimer = useRef<number | null>(null);
  const clearHoverTimer = useCallback(() => {
    if (hoverTimer.current !== null) {
      window.clearTimeout(hoverTimer.current);
      hoverTimer.current = null;
    }
  }, []);
  useEffect(() => clearHoverTimer, [clearHoverTimer]);

  const preloadWithPriority = useCallback((priority: "low" | "high") => {
    if (priority === "low" && isConstrainedConnection()) return;
    // The link and its focus survive the arrival (or failure) of the optional
    // controller. Only FAR FROM queues the route behind its own call.
    const later = entry?.prepare(to);
    const after = (work: () => void) => (later ? void later.then(work) : work());
    if (preloadedRoute.current !== to) {
      preloadedRoute.current = to;
      after(() => {
        const allowRetry = () => {
          if (preloadedRoute.current === to) preloadedRoute.current = null;
        };
        // TanStack can resolve with a failed match or no match list.
        void router.preloadRoute({ to }).then((matches) => {
          if (!matches || matches.some((match) => match.status === "error")) allowRetry();
        }, allowRetry);
      });
    }
    const assetKey = assets.join("\n");
    if (!assetKey) return;
    // Allow high-priority touch intent to promote even if a prior low-priority
    // preload ran or was skipped under Save-Data / 2G.
    if (
      preloadedAssetKey.current === assetKey &&
      (preloadedAssetPriority.current === "high" || priority === "low")
    ) {
      return;
    }
    preloadedAssetKey.current = assetKey;
    preloadedAssetPriority.current = priority;
    after(() => {
      const allowRetry = () => {
        if (preloadedAssetKey.current === assetKey && preloadedAssetPriority.current === priority) {
          preloadedAssetKey.current = null;
          preloadedAssetPriority.current = null;
        }
      };
      // A skipped request or a failed decode can complete without throwing.
      // Only another user intent should retry, never the completion itself.
      void preloadAssets(assets, () => undefined, priority).then(() => {
        if (!assetsWarmed(assets)) allowRetry();
      }, allowRetry);
    });
  }, [assets, entry, router, to]);

  const preloadDestination = useCallback(() => {
    clearHoverTimer();
    preloadWithPriority("high");
  }, [clearHoverTimer, preloadWithPriority]);

  const handlePointerEnter = useCallback(
    (e: ReactPointerEvent<HTMLAnchorElement>) => {
      if (e.pointerType === "touch") return;
      clearHoverTimer();
      hoverTimer.current = window.setTimeout(() => {
        hoverTimer.current = null;
        preloadWithPriority("low");
      }, 85);
    },
    [clearHoverTimer, preloadWithPriority],
  );
  const handleFocus = useCallback(() => preloadWithPriority("low"), [preloadWithPriority]);

  const onClick = (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) {
      return;
    }
    clearHoverTimer();
    e.preventDefault();
    e.stopPropagation();
    if (e.detail !== 0) e.currentTarget?.blur?.();
    beforeNavigate?.();
    // detail 0: activated from the keyboard (Enter), not a pointer.
    void go({ to, hash, search, assets, transition, focusDestination: e.detail === 0 });
  };

  return (
    <>
      <a
        ref={anchor}
        href={href}
        className={className}
        style={style}
        onPointerEnter={handlePointerEnter}
        onPointerLeave={clearHoverTimer}
        onFocus={handleFocus}
        onTouchStart={preloadDestination}
        onClick={onClick}
        {...rest}
      >
        {children}
      </a>
      {entry && (to === "/rexonance-saga" || to === "/far-from-saga") && (
        <ObserveEntry entry={entry} anchor={anchor} to={to} />
      )}
    </>
  );
}
