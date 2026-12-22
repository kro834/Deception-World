import { useSyncExternalStore } from "react";
import { TriangleAlert } from "lucide-react";
import loadErrorCss from "@/styles-load-error.css?url";
import { ZEUS_SURFACE_EVENT } from "@/lib/zeus-surface";

// The recovery surface must already be in the router when a route chunk fails.
// Keep the 404's library and recent records in their own lazy module.
const cueZeus = (node: HTMLElement | null) => {
  if (node) document.dispatchEvent(new Event(ZEUS_SURFACE_EVENT));
};

const isOffline = () => window.navigator?.onLine === false;

function watchConnection(update: () => void) {
  // A restored page or a resumed tab can miss online/offline events.
  const events = ["online", "offline", "pageshow", "focus"];
  const connection = (event: Event) => {
    if (event.type === "visibilitychange" && window.document.hidden) return;
    // Disabling a focused button would leave keyboard focus on the document.
    const active = window.document.activeElement;
    if (isOffline() && active?.matches(".app-load-error-actions button"))
      active.closest("main")?.focus({ preventScroll: true });
    update();
  };
  for (const type of events) window.addEventListener(type, connection);
  window.document.addEventListener("visibilitychange", connection);
  return () => {
    for (const type of events) window.removeEventListener(type, connection);
    window.document.removeEventListener("visibilitychange", connection);
  };
}

export function AppErrorComponent() {
  const offline = useSyncExternalStore(watchConnection, isOffline, () => false);
  const action = "flex min-h-12 items-center justify-center px-4 underline focus-visible:outline-2";
  return (
    <main
      ref={cueZeus}
      // The skip link's fallback before hydration (#main), as on other pages.
      id="main"
      tabIndex={-1}
      data-skip-native-target=""
      className="app-load-error flex h-dvh items-center justify-center overflow-y-auto bg-void px-6 py-8 text-center text-fg"
      aria-labelledby="load-error-heading"
      aria-describedby="load-error-description"
    >
      <div className="app-load-error-panel my-auto grid justify-items-center gap-4">
        <span className="text-gold" aria-hidden="true">
          <TriangleAlert className="size-10" strokeWidth={2} />
        </span>
        <h1 id="load-error-heading" className="font-display text-lg tracking-wide">
          ページを読み込めませんでした。
        </h1>
        <p id="load-error-description" className="text-sm text-muted">
          <span role="status">{offline && "オフラインです。"}</span>
          通信状態を確認して、もう一度読み込んでください。再読み込みでは現在のページのURLを保ったまま読み直します。資料室・検索から別の資料を開くこともできます。
        </p>
        <div className="app-load-error-actions flex flex-wrap justify-center gap-2">
          {/* A failed dynamic import stays cached for this document. Resetting
              only the error boundary can immediately fail again; a fresh
              document retries the module once the connection has recovered. */}
          <button
            type="button"
            className={`${action} disabled:opacity-60`}
            disabled={offline}
            onClick={() => {
              if (!isOffline()) window.location.reload();
            }}
          >
            ページを再読み込み
          </button>
          <a className={action} href="/world">
            WORLD ARCHIVEへ戻る
          </a>
          <a className={action} href="/library">
            資料室・しおりを開く
          </a>
          <a className={action} href="/search">
            全文検索
          </a>
        </div>
      </div>
      {/* Render the controls before the stylesheet. With precedence React
          can hold the entire commit while a failed connection times out. */}
      <link rel="stylesheet" href={loadErrorCss} onLoad={(event) => cueZeus(event.currentTarget)} />
    </main>
  );
}
