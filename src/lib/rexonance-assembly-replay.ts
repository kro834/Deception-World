export const REXONANCE_RESTART_EVENT = "rexonance:assembly-restart";

export function requestAssemblyRestart(runway: HTMLElement | null): boolean {
  return (
    runway !== null &&
    !runway.dispatchEvent(new Event(REXONANCE_RESTART_EVENT, { cancelable: true }))
  );
}

/** The restart can be queued before the movie controller is available. Both
 * the queue and the controller use the current motion preference. */
export function assemblyRestartAllowed(
  runway: HTMLElement,
  environment: Pick<Window, "document"> & Partial<Pick<Window, "matchMedia">>,
): boolean {
  const { document } = environment;
  return (
    runway.dataset.rznLoad !== "static" &&
    !document.hidden &&
    document.documentElement?.dataset?.worldEffects !== "economy" &&
    !environment.matchMedia?.("(prefers-reduced-motion: reduce), (forced-colors: active)").matches
  );
}
