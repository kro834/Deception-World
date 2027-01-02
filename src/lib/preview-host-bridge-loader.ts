import { resolveParentEmbedderOrigin } from "./preview-embedder-origin.ts";

type BridgeModule = typeof import("./preview-host-bridge");
type BridgeOptions = {
  navigate: (path: string) => void;
  routeTree: unknown;
  /** Whether React has taken over the page the document arrived with. */
  hydrated?: () => boolean;
};

// A page that never reports itself still gets its bridge.
const HYDRATION_TIMEOUT_MS = 5_000;

function whenHydrated({ hydrated }: BridgeOptions): { done: Promise<void>; stop: () => void } {
  let timer = 0;
  const done = new Promise<void>((resolve) => {
    if (!hydrated) return resolve();
    let left = HYDRATION_TIMEOUT_MS / 50;
    const look = () => {
      // One more turn once React has it: the page is committed in that one.
      if (hydrated() || (left -= 1) <= 0) timer = window.setTimeout(resolve, 50);
      else timer = window.setTimeout(look, 50);
    };
    look();
  });
  return { done, stop: () => void (timer && window.clearTimeout(timer)) };
}

/** The preview's validator is only needed inside an accepted preview frame. */
export function loadPreviewHostBridge(
  options: BridgeOptions,
  load: () => Promise<BridgeModule> = () => import("./preview-host-bridge"),
): () => void {
  if (typeof window === "undefined") return () => {};
  const parentOrigin = resolveParentEmbedderOrigin(
    window.parent === window,
    document.referrer,
    window.location.ancestorOrigins?.[0],
    window.location.hostname,
  );
  if (parentOrigin === null) return () => {};

  let disposed = false;
  let disposeBridge: (() => void) | undefined;
  const pending: MessageEvent[] = [];
  // Keep the parent's handshake and commands during the chunk fetch. Replaying
  // their original source/origin/data through the installed listener preserves
  // its existing schema, version and safe-path validation without a second
  // implementation of the protocol here.
  const remember = (event: MessageEvent) => {
    if (
      event.source === window.parent &&
      event.origin === parentOrigin &&
      event.data?.channel === "grok-preview-bridge"
    ) {
      pending.push(event);
    }
  };
  window.addEventListener("message", remember);

  // The router may not move before the page it arrived on has hydrated: React
  // then finds no route for the part it is hydrating, and builds the page again.
  const page = whenHydrated(options);
  void Promise.all([Promise.resolve().then(load), page.done])
    .then(([bridge]) => {
      if (disposed) return;
      window.removeEventListener("message", remember);
      disposeBridge = bridge.installPreviewHostBridge({
        navigate: options.navigate,
        getRoutePaths: () => bridge.collectRoutePathsFromTree(options.routeTree),
      });
      if (disposed) {
        disposeBridge();
        return;
      }
      for (const event of pending.splice(0)) {
        if (disposed) break;
        window.dispatchEvent(event);
      }
    })
    .catch(() => {
      page.stop();
      window.removeEventListener("message", remember);
      pending.length = 0;
    });

  return () => {
    disposed = true;
    page.stop();
    window.removeEventListener("message", remember);
    pending.length = 0;
    disposeBridge?.();
  };
}
