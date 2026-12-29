import { PUBLIC_DOCUMENT_PATHS } from "../../server/lib/public-document-cache.ts";

// Runs in the initial HTML, before React or even its module graph is available.
// Keep the server-rendered page and its links in place. Only the reader can
// request a fresh document, even if the entry stays unavailable across loads.
export function installStartupRecovery(environment, publicPaths) {
  const { document, location } = environment;
  const ready = "deception-world:startup-ready";
  const freshDocumentQuery = "?__dw_startup_reload=";
  const replaceAddress = (url) => {
    try {
      environment.history.replaceState(environment.history.state, "", url);
    } catch {
      // A restricted History API still permits the reader's normal reload.
    }
  };
  // The next document has already bypassed the shared shell cache. Restore the
  // reader's address before the router or fragment scroll reads it.
  if (
    location.search.startsWith(freshDocumentQuery) &&
    /^[a-z0-9]+$/.test(location.search.slice(freshDocumentQuery.length)) &&
    publicPaths.includes(location.pathname)
  ) {
    const url = new URL(location.href);
    url.search = "";
    replaceAddress(url.href);
  }
  // A frozen document can miss network events. Recheck when the reader returns.
  const connectionEvents = ["online", "offline", "pageshow", "focus"];
  let notice;
  let reload;
  let archive;
  let dismiss;
  let offlineHint;
  let entryUnavailable = false;

  const stopWaiting = () => {
    environment.clearTimeout(timer);
    environment.removeEventListener("error", entryFailed, { capture: true });
    document.removeEventListener("DOMContentLoaded", show);
  };
  const close = () => {
    stopWaiting();
    document.removeEventListener(ready, close);
    if (!notice) return;
    const returnFocus = notice.contains(document.activeElement);
    notice.hidden = true;
    offlineHint.hidden = true;
    reload.disabled = false;
    archive.removeAttribute("href");
    archive.hidden = true;
    environment.removeEventListener("click", activate, { capture: true });
    for (const type of connectionEvents) environment.removeEventListener(type, connection);
    document.removeEventListener("visibilitychange", connection);
    if (returnFocus) {
      document
        .querySelector(
          ".dw-skip-link, .command-deck-skip, .cine-work-index, .home-works-fallback a",
        )
        ?.focus({ preventScroll: true });
    }
  };
  const connection = (event) => {
    if (event?.type === "visibilitychange" && document.hidden) return;
    const offline = environment.navigator.onLine === false;
    if (offline && (document.activeElement === reload || document.activeElement === archive))
      dismiss.focus({ preventScroll: true });
    offlineHint.hidden = !offline;
    reload.disabled = offline;
    archive.hidden = offline;
    // Keep this out of the document's native link list until it is usable.
    if (offline) archive.removeAttribute("href");
    else archive.href = archive.dataset.archive;
  };
  const reloadDocument = () => {
    if (entryUnavailable && !location.search && publicPaths.includes(location.pathname)) {
      // A plain reload can receive the same cached HTML with retired chunk
      // names. Query URLs skip shared document caching. Keep the history entry
      // and native reload semantics so scroll restoration still applies.
      const url = new URL(location.href);
      url.search = freshDocumentQuery + Date.now().toString(36);
      replaceAddress(url.href);
    }
    location.reload();
  };
  const activate = (event) => {
    const button = event.target?.closest?.("button");
    if (button !== dismiss && button !== reload) return;
    // React can intercept and replay clicks at document level while a route
    // module is pending. Handle only these two native buttons before that.
    event.stopPropagation();
    if (button === dismiss) close();
    else if (environment.navigator.onLine !== false) reloadDocument();
  };
  const show = () => {
    if (notice) return;
    const panel = document.getElementById("startup-recovery");
    reload = panel?.querySelector("[data-reload]");
    archive = panel?.querySelector("[data-archive]");
    dismiss = panel?.querySelector("[data-dismiss]");
    offlineHint = panel?.querySelector("[data-offline]");
    if (!reload || !archive || !dismiss || !offlineHint) {
      // A slow HTML stream can pause partway through the controls.
      if (document.readyState === "loading")
        document.addEventListener("DOMContentLoaded", show, { once: true });
      return;
    }
    notice = panel;
    stopWaiting();
    connection();
    for (const type of connectionEvents) environment.addEventListener(type, connection);
    document.addEventListener("visibilitychange", connection);
    environment.addEventListener("click", activate, { capture: true });
    notice.hidden = false;
  };
  let retried = false;
  const retryEntry = (target, url) => {
    // WebKit can reuse a failed module even after reloading the HTML. Give
    // only our hashed entry a fresh URL, once, on that reload. A pending or
    // merely slow module must never start a second copy of the application.
    if (
      retried || environment.navigator.onLine === false ||
      environment.performance?.getEntriesByType?.("navigation")?.[0]?.type !== "reload"
    ) return false;
    retried = true;
    try {
      const script = document.createElement("script");
      script.type = "module";
      script.async = true;
      for (const key of ["crossOrigin", "nonce", "integrity", "referrerPolicy"])
        if (target[key] != null) script[key] = target[key];
      script.onload = script.onerror = () => script.remove();
      url.searchParams.set("startup-retry", Date.now().toString(36));
      script.src = url.href;
      document.body.append(script);
      return true;
    } catch {
      // If the browser refuses an injected script, keep the native controls.
      return false;
    }
  };
  const entryFailed = ({ target }) => {
    // The router emits one async module in the body. A preload, an image or
    // a failure in an optional feature says nothing about the app starting.
    if (
      target?.tagName === "SCRIPT" &&
      target.type === "module" &&
      target.parentNode === document.body &&
      target.src
    ) {
      const url = new URL(target.src);
      if (url.origin !== location.origin) return;
      if (
        target.async && /^\/assets\/index-[\w-]{8}\.js$/.test(url.pathname) &&
        !url.search && !url.hash && !url.username && !url.password
      ) {
        entryUnavailable = true;
        if (retryEntry(target, url)) return;
      }
      show();
    }
  };
  const timer = environment.setTimeout(show, 12_000);
  environment.addEventListener("error", entryFailed, { capture: true });
  // Read by holdDepartingPage (offline-chunk-failure.ts) when the app starts.
  environment.addEventListener("beforeunload", () => { environment.departing = true; });
  document.addEventListener(ready, close);
}

export const STARTUP_RECOVERY_SCRIPT = `(${installStartupRecovery.toString()})(window,${JSON.stringify([...PUBLIC_DOCUMENT_PATHS])});`;
