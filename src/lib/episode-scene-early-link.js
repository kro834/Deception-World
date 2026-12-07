export const EPISODE_SCENE_NATIVE_KEY = "dw-episode-scene-native-v1";

/** The SSR story runs this before its first reference link. Store the exact
 * native navigation only; default navigation and React's SPA handler keep
 * their own timing. This function is also emitted as a self-contained script. */
export function installEpisodeSceneEarlyLink(environment, storageKey) {
  if (environment.__dwEpisodeSceneEarlyLink) return;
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

export const EARLY_EPISODE_SCENE_LINK_SCRIPT = `(${installEpisodeSceneEarlyLink.toString()})(window,${JSON.stringify(EPISODE_SCENE_NATIVE_KEY)});`;
