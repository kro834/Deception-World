/** Keep one prepared kit for visible World ↔ Rexonance return visits, not
 * for the entire session; one prepared on spec and not played yet, for as long
 * as its tab is seen. No downloads, preparations or animation frames. */
export function createRexonanceCallRetention(
  release: () => void,
  drawing: () => boolean,
  environment = window,
) {
  let timer = 0;
  let watching = false;
  let leaving = false;
  let spare = false;
  const document = environment.document;
  const cancel = () => {
    if (timer) environment.clearTimeout(timer);
    timer = 0;
    watching = false;
    document.removeEventListener("visibilitychange", check);
    environment.removeEventListener("pagehide", pagehide);
  };
  function pagehide() {
    leaving = true;
    check();
  }
  function check() {
    if (timer) environment.clearTimeout(timer);
    timer = 0;
    if (!watching) return;
    const retain =
      !leaving &&
      !document.hidden &&
      (spare || /^\/(world|rexonance-saga)\/?$/.test(environment.location.pathname)) &&
      document.documentElement.dataset.worldEffects !== "economy" &&
      !environment.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Never zero a canvas or close an ImageBitmap still owned by a call.
    if (!drawing() && !retain) {
      cancel();
      release();
      return;
    }
    // A spare kit only waits for its tab to hide: no timer.
    if (!spare || !retain) timer = environment.setTimeout(check, 1000);
  }
  const watch = (unplayed: boolean) => {
    cancel();
    watching = true;
    leaving = false;
    spare = unplayed;
    document.addEventListener("visibilitychange", check);
    environment.addEventListener("pagehide", pagehide);
    check();
  };
  return {
    acquire: cancel,
    /** After a call. */
    retain: () => watch(false),
    /** Prepared for a call that may never come (an opened menu, World's doorway). */
    spare: () => watch(true),
  };
}
