export const EPISODE_SCENE_NATIVE_KEY = "dw-episode-scene-native-v1";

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
            episodeSceneEarlyOpen: { href: source.href, hash },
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

export const EARLY_EPISODE_SCENE_LINK_SCRIPT = `(${installEpisodeSceneEarlyLink.toString()})(window,${JSON.stringify(EPISODE_SCENE_NATIVE_KEY)});`;
