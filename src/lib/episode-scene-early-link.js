import { scheduleDossierFrame } from "./dossier-anchor-frame.ts";
import { isWorldEpisodeSceneId } from "./episode-scene-paths.ts";
import { EPISODE_SCENE_NATIVE_KEY } from "./reading-return-keys.js";

export { EPISODE_SCENE_NATIVE_KEY };

/** The SSR story runs this before its first reference link. Store the exact
 * native navigation only; default navigation and React's SPA handler keep
 * their own timing. This function is also emitted as a self-contained script. */
export function installEpisodeSceneEarlyLink(environment, storageKey) {
  if (environment.__dwEpisodeSceneEarlyLink) return;
  // TanStack initializes an unkeyed document entry by replacing its state.
  // Read the native Back snapshot before the router starts doing that.
  const [navigation] = environment.performance.getEntriesByType("navigation");
  if (navigation?.type === "back_forward")
    environment.__dwEpisodeSceneEarlyOpen = environment.history.state?.episodeSceneEarlyOpen;
  const capture = (event) => {
    if (
      !event.isTrusted ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      environment.document.hidden
    )
      return;
    const link = event.target?.closest?.("a[data-episode-scene-link]");
    if (!link || (link.target && link.target !== "_self") || link.hasAttribute("download")) return;
    const references = link.closest("[data-episode-scene-references]");
    const hash = references?.getAttribute("data-episode-scene-references");
    if (
      !hash ||
      references.previousElementSibling?.id !== hash ||
      !references.closest(".episode-page")
    )
      return;
    const source = new URL(environment.location.href);
    const destination = new URL(link.href);
    if (source.origin !== destination.origin || !destination.hash) return;
    try {
      environment.sessionStorage.setItem(
        storageKey,
        JSON.stringify({
          source: source.href,
          destination: destination.href,
          hash,
          created: environment.Date.now(),
        }),
      );
    } catch {
      // An unavailable store never changes the behavior of the native link.
    }
    if (references.open) {
      try {
        environment.History.prototype.replaceState.call(
          environment.history,
          {
            ...environment.history.state,
            episodeSceneEarlyOpen: { href: source.href, hash, scrollY: environment.scrollY },
          },
          "",
        );
      } catch {
        // The browser's Back still works when history writes are unavailable.
      }
    }
  };
  environment.addEventListener("click", capture);
  environment.__dwEpisodeSceneEarlyLink = () => {
    environment.removeEventListener("click", capture);
    delete environment.__dwEpisodeSceneEarlyLink;
  };
}

export function releaseEpisodeSceneEarlyLink(environment = globalThis.window) {
  environment?.__dwEpisodeSceneEarlyLink?.();
}

export function takeEpisodeSceneEarlyOpen(environment = globalThis.window) {
  const saved = environment?.__dwEpisodeSceneEarlyOpen;
  if (!saved || !environment) return undefined;
  delete environment.__dwEpisodeSceneEarlyOpen;
  // A keyed entry can survive router initialization with the snapshot still
  // attached. Retire it before a later departure can reuse an old disclosure.
  const state = environment.history.state;
  if (state?.episodeSceneEarlyOpen) {
    try {
      const next = { ...state };
      delete next.episodeSceneEarlyOpen;
      environment.History.prototype.replaceState.call(environment.history, next, "");
    } catch {
      // The snapshot can still be used for this document.
    }
  }
  return saved.href === environment.location.href ? saved.hash : undefined;
}

/**
 * @param {HTMLElement | null} story
 * @param {string} sceneId
 */
export function openEpisodeSceneReferences(story, sceneId) {
  const doc = story?.ownerDocument;
  const references = doc?.getElementById(sceneId)?.nextElementSibling;
  if (
    !doc?.defaultView ||
    !(references instanceof doc.defaultView.HTMLDetailsElement) ||
    !story.contains(references) ||
    references.dataset.episodeSceneReferences !== sceneId
  )
    return;
  const fold = references.closest("details.ep-story-more");
  if (fold && story.contains(fold)) fold.open = true;
  references.open = true;
  return references;
}

// A cold Back can replace the native offset with zero before the story hydrates.
// Only repair an off-screen disclosure, leaving fragments and fresh visits alone.
export function restoreEpisodeSceneEarlyOpen(
  story,
  environment = globalThis.window,
  schedule = scheduleDossierFrame,
) {
  const y = environment?.__dwEpisodeSceneEarlyOpen?.scrollY;
  const scene = takeEpisodeSceneEarlyOpen(environment);
  if (typeof scene !== "string" || !isWorldEpisodeSceneId(scene)) return;
  const panel = openEpisodeSceneReferences(story, scene);
  if (!panel || environment.location.hash) return;
  const { href } = environment.location;
  const entry = environment.history.state?.__TSR_key;
  return schedule(() => {
    if (
      environment.location.href !== href ||
      environment.history.state?.__TSR_key !== entry ||
      !panel.isConnected ||
      !panel.open ||
      panel.closest("details:not([open])")
    )
      return;
    const { top, bottom } = panel.getBoundingClientRect();
    if (bottom > 0 && top < environment.innerHeight) return;
    const delta = Number.isFinite(y) && y >= 0 ? y - environment.scrollY : NaN;
    if (bottom > delta && top - delta < environment.innerHeight)
      environment.scrollTo({ top: y, behavior: "instant" });
    else panel.scrollIntoView({ block: "center", behavior: "instant" });
  });
}

export const EARLY_EPISODE_SCENE_LINK_SCRIPT = `(${installEpisodeSceneEarlyLink.toString()})(window,${JSON.stringify(EPISODE_SCENE_NATIVE_KEY)});`;
