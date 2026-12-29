export const REXONANCE_RESTART_EVENT = "rexonance:assembly-restart";
export const REXONANCE_CHAPTER_EVENT = "rexonance:assembly-chapter";
/** How far (px) a touch must move before it reads as the reader's scroll. */
export const MOVIE_TOUCH_SLOP = 10;

/** The keys that scroll a page: pressed outside the control, they pause. */
export const MOVIE_SCROLL_KEYS: ReadonlySet<string> = new Set([
  "ArrowUp",
  "ArrowDown",
  "PageUp",
  "PageDown",
  "Home",
  "End",
  " ",
  "Spacebar",
]);
/** Elements that take the scroll keys for themselves (outside the control):
 * a press there is not the reader scrolling the page. */
const MOVIE_KEY_FIELDS =
  'input, textarea, select, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="searchbox"], [role="combobox"], [role="listbox"], [role="option"], [role="slider"], [role="spinbutton"], [role="radio"], [role="tab"], [role="menuitem"]';
/** Elements Space presses (their arrows still scroll the page). */
const MOVIE_KEY_BUTTONS = 'button, summary, [role="button"], [role="checkbox"], [role="switch"]';

/** A scroll key that is the page's: not a shortcut (Ctrl, ⌘ or Alt held),
 * and not a key the focused element takes for itself — a field's own
 * (typing, a slider's or a list's arrows), or Space pressing a button. */
export function scrollsThePage(event: KeyboardEvent) {
  if (!MOVIE_SCROLL_KEYS.has(event.key)) return false;
  if (event.ctrlKey || event.metaKey || event.altKey) return false;
  const target = event.target as Element | null;
  if (typeof target?.closest !== "function") return true;
  if (target.closest(MOVIE_KEY_FIELDS)) return false;
  const space = event.key === " " || event.key === "Spacebar";
  return !(space && target.closest(MOVIE_KEY_BUTTONS));
}

type RestartEnvironment = Pick<Window, "document"> & Partial<Pick<Window, "matchMedia">>;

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
  environment: RestartEnvironment,
): boolean {
  const { document } = environment;
  return (
    runway.dataset.rznLoad !== "static" &&
    !document.hidden &&
    document.documentElement?.dataset?.worldEffects !== "economy" &&
    !environment.matchMedia?.("(prefers-reduced-motion: reduce), (forced-colors: active)").matches
  );
}

/** A guide choice may wait first for the movie chunk, then for the scene.
 * Either wait belongs to the form and chapter where the reader asked. */
export function watchAssemblyRestart(
  site: string | undefined,
  runway: HTMLElement,
  environment: RestartEnvironment & Pick<Window, "addEventListener" | "removeEventListener">,
  cancel: () => void,
) {
  // The other selectors request autoplay for Ultra, but switching back
  // to a regular form issues no new restart to replace a pending one.
  const form = runway.dataset.form;
  const allowed = () => form === runway.dataset.form && assemblyRestartAllowed(runway, environment);
  if (site !== "rexonance") return { allowed, stop() {} };
  const { document } = environment;
  const hash = document.location?.hash;
  const onHash = () => cancel();
  // The side menu's GuardedLink stops propagation and uses pushState.
  // Catch that click before React, including a second jump to the same hash.
  const onChapter = (event: MouseEvent) => {
    if (event.defaultPrevented || event.button !== 0 || event.ctrlKey || event.metaKey ||
        event.shiftKey || event.altKey) return;
    const link = (event.target as Element | null)?.closest?.('a[href*="#"]:not([download])');
    if (!link) return;
    const href = link.getAttribute("href");
    if (!href?.startsWith("#") && !href?.startsWith(`${document.location?.pathname}#`)) return;
    if (href === "#assembly" && link.closest?.(".rxs-assembly-footer")) return;
    const target = link.getAttribute("target");
    if (!target || target === "_self") cancel();
  };
  const capture = { passive: true, capture: true };
  environment.addEventListener("click", onChapter, capture);
  environment.addEventListener("hashchange", onHash);
  return {
    allowed: () => hash === document.location?.hash && allowed(),
    stop() {
      environment.removeEventListener("click", onChapter, capture);
      environment.removeEventListener("hashchange", onHash);
    },
  };
}

/** An explicit chapter jump or Tab to another part of the page hands the
 * scroll back, even before the movie controller or the suit is ready. */
export function watchRexonanceMovieNavigation(
  control: HTMLElement,
  environment: Pick<Window, "document" | "addEventListener" | "removeEventListener">,
  leave: () => void,
) {
  if (control.dataset.site !== "rexonance") return () => {};
  const { document } = environment;
  // Keep a native picker's focus restoration, taps and the movie's own
  // Tab order out of this. Option-Tab includes links on macOS.
  let tabbing = false;
  const onKey = (event: KeyboardEvent) => {
    tabbing =
      event.type === "keydown" &&
      event.key === "Tab" &&
      !event.defaultPrevented &&
      !event.ctrlKey &&
      !event.metaKey;
  };
  const onFocus = (event: FocusEvent) => {
    if (!tabbing) return;
    tabbing = false;
    if (!control.contains(event.target as Node | null)) leave();
  };
  // Re-selecting the current chapter does not send a hashchange. A replay
  // accepted by the controller has already cancelled its fallback link.
  const onLink = (event: MouseEvent) => {
    if (
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.altKey ||
      event.shiftKey
    )
      return;
    const link = (event.target as Element | null)?.closest?.<HTMLAnchorElement>('a[href^="#"]');
    if (link && !link.hasAttribute("download") && (!link.target || link.target === "_self"))
      leave();
  };
  document.addEventListener("keydown", onKey);
  document.addEventListener("keyup", onKey);
  document.addEventListener("focusin", onFocus);
  document.addEventListener("click", onLink);
  control.addEventListener(REXONANCE_CHAPTER_EVENT, leave);
  environment.addEventListener("hashchange", leave);
  return () => {
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("keyup", onKey);
    document.removeEventListener("focusin", onFocus);
    document.removeEventListener("click", onLink);
    control.removeEventListener(REXONANCE_CHAPTER_EVENT, leave);
    environment.removeEventListener("hashchange", leave);
  };
}

/** While the controller chunk is in flight there is no movie to pause.
 * A vertical gesture on the page cancels the queued restart alone. */
export function watchQueuedAssemblyRestart(
  control: HTMLElement,
  environment: Pick<Window, "document" | "addEventListener" | "removeEventListener">,
  cancel: () => void,
) {
  const stopNavigation = watchRexonanceMovieNavigation(control, environment, cancel);
  if (control.dataset.site !== "rexonance") return stopNavigation;
  const onPage = (event: Event) =>
    !event.defaultPrevented &&
    !(event.target as Element | null)?.closest?.(
      'select, input, textarea, [contenteditable="true"], [role="dialog"], dialog, #site-side-panel',
    );
  const key = (event: KeyboardEvent) => {
    if (scrollsThePage(event) && onPage(event)) cancel();
  };
  const wheel = (event: WheelEvent) => {
    if (event.ctrlKey || event.metaKey || event.altKey || event.shiftKey) return;
    if (Math.abs(event.deltaY) > Math.abs(event.deltaX) && onPage(event)) cancel();
  };
  let start: { x: number; y: number } | undefined;
  const begin = (event: TouchEvent) => {
    const touch = event.touches.length === 1 && onPage(event) ? event.touches[0] : undefined;
    start = touch && { x: touch.clientX, y: touch.clientY };
  };
  const move = (event: TouchEvent) => {
    if (!start || event.touches.length !== 1 || event.defaultPrevented) return;
    const touch = event.touches[0];
    const dy = Math.abs(touch.clientY - start.y);
    if (dy > MOVIE_TOUCH_SLOP && dy > Math.abs(touch.clientX - start.x)) cancel();
  };
  environment.addEventListener("keydown", key);
  environment.addEventListener("wheel", wheel, { passive: true });
  environment.addEventListener("touchstart", begin, { passive: true });
  environment.addEventListener("touchmove", move, { passive: true });
  return () => {
    stopNavigation();
    environment.removeEventListener("keydown", key);
    environment.removeEventListener("wheel", wheel);
    environment.removeEventListener("touchstart", begin);
    environment.removeEventListener("touchmove", move);
  };
}
