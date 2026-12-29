// Runs in the initial HTML, ahead of the first stylesheet (the server moves it
// there: promoteEarlyScripts in scripts/grok-pwa-shared.mjs). One sheet whose
// answer never comes, or stops half way, holds the first paint and every inline
// script below it for as long as the browser keeps waiting: a blank page for
// minutes. When no sheet has arrived for a while, the missing ones are asked
// for once more under a fresh address; if that brings nothing either, the page
// is shown without them, and a sheet that still arrives takes its place.
export function installStylesheetRecovery(environment) {
  const { document } = environment;
  document.currentScript?.remove();
  const started = Date.now();
  const assetRoot = `${environment.location.origin}/assets/`;
  const settled = new WeakSet();
  const second = new Map();
  let lastArrival = 0;
  let timer;

  // A sheet that no longer matches stops holding the page (`disabled` would
  // free the scripts but not WebKit's first paint). Its own late arrival
  // puts it back, in the same place in the cascade.
  const release = (link) => {
    const { media } = link;
    link.addEventListener("load", () => (link.media = media), { once: true });
    link.media = "not all";
  };
  const retry = (link, failed = false) => {
    const again = link.cloneNode();
    again.href = `${link.href}${link.href.includes("?") ? "&" : "?"}retry=1`;
    settled.add(again);
    // A preload neither holds first paint nor makes window.load wait for a
    // stalled retry. Keep its place and promote it only once bytes arrive.
    again.rel = "preload";
    again.as = "style";
    const answered = () => {
      if (failed || settled.has(link)) return;
      settled.add(link);
      release(link);
    };
    if (!failed) {
      second.set(link, again);
      link.addEventListener("load", () => {
        // A late successful original owns the slot if the copy has not applied.
        if (again.sheet) return;
        second.delete(link);
        again.remove();
      }, { once: true });
    }
    again.addEventListener("load", () => {
      if (!again.isConnected) return;
      if (!failed) again.addEventListener("load", answered, { once: true });
      again.rel = "stylesheet";
    }, { once: true });
    if (!failed) again.addEventListener("error", answered, { once: true });
    link.after(again);
  };
  const wait = () => {
    environment.clearTimeout(timer);
    // A slow link still brings a sheet now and then: it gets twice the time
    // everything so far has taken. The second request gets longer, because
    // Chromium needs 10 s more to notice a dead connection and open a new one.
    timer = environment.setTimeout(check, Math.max(second.size ? 15_000 : 12_000, lastArrival * 2));
  };
  const check = () => {
    for (const link of document.querySelectorAll('link[rel="stylesheet"]')) {
      if (link.sheet || settled.has(link)) continue;
      const copy = second.get(link);
      if (copy) {
        settled.add(link);
        release(link);
        // WebKit holds the paint for a sheet a script has added, too.
        if (copy.rel === "stylesheet" && !copy.sheet) release(copy);
        continue;
      }
      retry(link);
    }
    wait();
  };
  const buildSheet = (link) =>
    link.parentNode === document.head &&
    link.href.startsWith(assetRoot) &&
    /^[\w.-]+-[\w-]{8}\.css$/.test(link.href.slice(assetRoot.length));
  const rejected = (link) => {
    if (settled.has(link)) return;
    settled.add(link);
    const copy = second.get(link);
    if (copy) {
      if (copy.rel === "stylesheet" && !copy.sheet) release(copy);
    } else if (buildSheet(link) && environment.navigator?.onLine !== false) {
      retry(link, true);
    }
  };
  const arrived = ({ type, target }) => {
    if (target?.rel !== "stylesheet") return;
    if (type === "error") rejected(target);
    else if (target.sheet) settled.add(target);
    lastArrival = Date.now() - started;
    wait();
  };
  const stop = () => {
    environment.clearTimeout(timer);
    document.removeEventListener("load", arrived, true);
    document.removeEventListener("error", arrived, true);
    // WebKit can report a failed sheet after DOMContentLoaded, even when
    // .sheet is already populated. Hand only the initial loader-owned links
    // their pending terminal event; don't extend the global watcher/timer.
    for (const link of document.querySelectorAll('link[rel="stylesheet"]')) {
      if (settled.has(link) || !buildSheet(link)) continue;
      const href = link.href;
      const finish = ({ type }) => {
        link.removeEventListener("error", finish);
        link.removeEventListener("load", finish);
        if (type === "error" && link.href === href && link.rel === "stylesheet") rejected(link);
      };
      link.addEventListener("error", finish);
      link.addEventListener("load", finish);
    }
  };
  document.addEventListener("load", arrived, true);
  document.addEventListener("error", arrived, true);
  // The parser is past every sheet: nothing is held up any more.
  document.addEventListener("DOMContentLoaded", stop, { once: true });
  wait();
}

export const STYLESHEET_RECOVERY_SCRIPT = `(${installStylesheetRecovery.toString()})(window);`;
