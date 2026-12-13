// Runs in the initial HTML, before React or even its module graph is available.
// Keep the server-rendered page and its links in place. Only the reader can
// request a fresh document, even if the entry stays unavailable across loads.
export function installStartupRecovery(environment) {
  const { document } = environment;
  const ready = "deception-world:startup-ready";
  let notice;
  let reload;
  let archive;
  let dismiss;
  let offlineHint;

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
    environment.removeEventListener("online", connection);
    environment.removeEventListener("offline", connection);
    if (returnFocus) {
      document
        .querySelector(
          ".dw-skip-link, .command-deck-skip, .cine-work-index, .home-works-fallback a",
        )
        ?.focus({ preventScroll: true });
    }
  };
  const connection = () => {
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
  const activate = (event) => {
    const button = event.target?.closest?.("button");
    if (button !== dismiss && button !== reload) return;
    // React can intercept and replay clicks at document level while a route
    // module is pending. Handle only these two native buttons before that.
    event.stopPropagation();
    if (button === dismiss) close();
    else if (environment.navigator.onLine !== false) environment.location.reload();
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
    environment.addEventListener("online", connection);
    environment.addEventListener("offline", connection);
    environment.addEventListener("click", activate, { capture: true });
    notice.hidden = false;
  };
  const entryFailed = ({ target }) => {
    // The router emits one async module in the body. A preload, an image or
    // a failure in an optional feature says nothing about the app starting.
    if (
      target?.tagName === "SCRIPT" &&
      target.type === "module" &&
      target.parentNode === document.body &&
      target.src &&
      new URL(target.src).origin === environment.location.origin
    )
      show();
  };
  const timer = environment.setTimeout(show, 12_000);
  environment.addEventListener("error", entryFailed, { capture: true });
  document.addEventListener(ready, close);
}

export const STARTUP_RECOVERY_SCRIPT = `(${installStartupRecovery.toString()})(window);`;
