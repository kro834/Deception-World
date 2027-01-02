import type { AnyRouter } from "@tanstack/react-router";
import type { MouseEvent as ReactMouseEvent } from "react";

const disclosureSelector = "details.wa-episode-disclosure";
const episodeAnchor = /^wa-(?:episode-\d{2}(?:-\d+)?|event-\d{2}(?:-\d+)?-\d{2,})$/;
const openEntries = new Map<string, ReadonlySet<string>>();
const historyLimit = 64;
const storageKey = "dw-world-episode-folds-v1";

// A reader can leave for the library, reload it, then come Back. Restore the
// folds before the router reapplies the position in that longer document.
// Keep only the open episode IDs and the corresponding tab-history keys.
function readFolds(environment: Window, disclosures: HTMLDetailsElement[]) {
  if (openEntries.size) return;
  try {
    const entries: unknown = JSON.parse(environment.sessionStorage.getItem(storageKey) ?? "[]");
    if (!Array.isArray(entries)) return;
    for (const row of entries.slice(-historyLimit)) {
      if (!Array.isArray(row) || typeof row[0] !== "string" || !Array.isArray(row[1])) continue;
      const ids = disclosures.filter(({ id }) => row[1].includes(id)).map(({ id }) => id);
      if (ids.length) openEntries.set(row[0], new Set(ids));
    }
  } catch {
    // Storage is optional, as on a private tab.
  }
}

function saveFolds(environment: Window) {
  try {
    const open = [...openEntries].filter(([, ids]) => ids.size).map(([key, ids]) => [key, [...ids]]);
    if (open.length) environment.sessionStorage.setItem(storageKey, JSON.stringify(open));
    else environment.sessionStorage.removeItem(storageKey);
  } catch {
    // The in-memory history remains usable.
  }
}

function readEpisodeAnchor(hash: string) {
  try {
    const id = decodeURIComponent(hash.replace(/^#/, ""));
    return episodeAnchor.test(id) ? id : null;
  } catch {
    return null;
  }
}

export function revealWorldEpisode(hash: string, doc = document) {
  const id = readEpisodeAnchor(hash);
  if (!id) return;
  const target = doc.getElementById(id);
  const details = target?.closest<HTMLDetailsElement>(disclosureSelector);
  if (!details || details.open) return;
  details.open = true;
  return target;
}

export function repeatWorldEpisodeIndex(event: ReactMouseEvent<HTMLAnchorElement>) {
  if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
      event.altKey || event.shiftKey) return;
  const { hash, ownerDocument: doc } = event.currentTarget;
  if (doc.defaultView?.location.hash !== hash) return;
  const index = doc.getElementById("episode-notes");
  if (!index) return;
  // Selecting the current fragment again keeps its history entry and open
  // cards. A different URL is a normal native link, including with no JS.
  event.preventDefault();
  index.scrollIntoView({ block: "start", behavior: "instant" });
  index.focus({ preventScroll: true });
}

export function mountWorldEpisodeDisclosures(
  root: HTMLElement,
  router: Pick<AnyRouter, "subscribe">,
  environment = window,
) {
  const doc = root.ownerDocument;
  const disclosures = [...root.querySelectorAll<HTMLDetailsElement>(disclosureSelector)];
  const key = (): string | undefined => environment.history.state?.__TSR_key;
  let nativeDeparture: { key: string | undefined; id: string } | undefined;

  const remember = (entryKey: string | undefined) => {
    if (!entryKey) return;
    // Navigation can unmount the annex. On return, its open cards must produce
    // the same layout before scroll and an inline word link's focus are restored.
    openEntries.delete(entryKey);
    openEntries.set(entryKey, new Set(disclosures.filter(({ open }) => open).map(({ id }) => id)));
    if (openEntries.size > historyLimit) openEntries.delete(openEntries.keys().next().value!);
  };
  const restore = (entryKey: string | undefined, hash: string) => {
    const saved = entryKey ? openEntries.get(entryKey) : undefined;
    if (saved) for (const details of disclosures) details.open = saved.has(details.id);
    revealWorldEpisode(hash, doc);
  };

  readFolds(environment, disclosures);
  restore(key(), environment.location.hash);
  const saveOnExit = () => {
    if (environment.location.pathname !== "/world") return;
    remember(key());
    saveFolds(environment);
  };
  const stop = router.subscribe("onBeforeNavigate", ({ fromLocation, toLocation }) => {
    const source = fromLocation?.state.__TSR_key;
    const prepared = nativeDeparture && nativeDeparture.key === source &&
      nativeDeparture.id === readEpisodeAnchor(toLocation.hash);
    nativeDeparture = undefined;
    if (fromLocation?.pathname === "/world" && !prepared) remember(source);
    if (toLocation.pathname !== "/world") {
      if (fromLocation?.pathname === "/world") saveFolds(environment);
      return;
    }
    const destination = toLocation.state.__TSR_key;
    restore(destination === source ? undefined : destination, toLocation.hash);
  });

  const nativeLink = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey ||
        event.altKey || event.shiftKey) return;
    const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>(
      'a[href*="#"]:not([download], [target]:not([target="_self"]))',
    );
    if (!link || !link.hash || link.origin !== environment.location.origin ||
        link.pathname !== "/world" || environment.location.pathname !== "/world" ||
        link.search !== environment.location.search) return;
    const id = readEpisodeAnchor(link.hash);
    if (!id) return;
    const source = key();
    remember(source);
    if (revealWorldEpisode(id, doc)) nativeDeparture = { key: source, id };
  };
  const nativeHash = () => {
    if (environment.location.pathname !== "/world") return;
    // A script can set location.hash without a link activation. If native
    // navigation already revealed its target, leave scroll to the browser.
    revealWorldEpisode(environment.location.hash, doc)?.scrollIntoView({ block: "start" });
  };
  const toggle = () => {
    const current = key();
    if (environment.location.pathname === "/world" && nativeDeparture?.key !== current) remember(current);
  };
  environment.addEventListener("click", nativeLink, true);
  environment.addEventListener("hashchange", nativeHash);
  environment.addEventListener("pagehide", saveOnExit);
  root.addEventListener("toggle", toggle, true);
  return () => {
    stop();
    environment.removeEventListener("click", nativeLink, true);
    environment.removeEventListener("hashchange", nativeHash);
    environment.removeEventListener("pagehide", saveOnExit);
    root.removeEventListener("toggle", toggle, true);
  };
}
