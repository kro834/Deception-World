/** A press on a button of the server's page before React is there.
 *
 * The whole page can be read from the first paint, but its buttons answer only
 * once the app has loaded: seconds on a phone, and every press in them was
 * lost (a file's tabs, the special sites' chapter list, the tours, the search
 * suggestions). Keep the last one and make it again on the same button when
 * React owns it. Links, forms, fields and disclosures work without React; the
 * menu button and the World's annex prevent the event for their own scripts.
 *
 * The press stands only while the reader waits for it: a scroll, a key,
 * another press, another URL, a hidden page or 15 seconds end it.
 *
 * Self-contained: its source also runs in the head, in the server's HTML only. */
export function installEarlyPress(environment = globalThis.window) {
  const { document } = environment;
  let press = null;
  let timer = 0;
  let started = false;
  const owned = (element) =>
    Object.keys(element).some((key) => key.startsWith("__reactProps$"));
  const clear = () => {
    press = null;
    environment.clearTimeout(timer);
  };
  const onVisibility = () => {
    // The page can become visible again before the next readiness check.
    if (document.hidden) clear();
  };
  const start = () => {
    started = true;
  };
  const answer = () => {
    const { button, href, until, seen } = press;
    if (
      !button.isConnected ||
      document.hidden ||
      environment.location.href !== href ||
      environment.performance.now() > until
    )
      return clear();
    // One more turn after React takes the button: its effects run in it.
    if (!started || !seen) {
      press.seen = started && owned(button);
      timer = environment.setTimeout(answer, 50);
      return;
    }
    const { detail, clientX, clientY } = press;
    clear();
    if (button.disabled || button.closest("[inert], [hidden]")) return;
    button.dispatchEvent(
      new environment.MouseEvent("click", {
        bubbles: true,
        cancelable: true,
        composed: true,
        view: environment,
        detail,
        clientX,
        clientY,
      }),
    );
  };
  const capture = (event) => {
    if (!event.isTrusted) return;
    clear();
    const main = document.querySelector("main");
    if (started && main && owned(main)) return stop();
    const button = event.target?.closest?.("button");
    if (
      !button ||
      button.form ||
      event.button !== 0 ||
      event.altKey ||
      event.ctrlKey ||
      event.metaKey ||
      event.shiftKey ||
      owned(button) ||
      button.closest('#startup-recovery, [aria-disabled="true"]')
    )
      return;
    const { detail, clientX, clientY } = event;
    const next = {
      button,
      detail,
      clientX,
      clientY,
      href: environment.location.href,
      until: environment.performance.now() + 15_000,
      seen: false,
    };
    // React answers by itself where it can already hydrate the button.
    timer = environment.setTimeout(() => {
      if (event.defaultPrevented || owned(button)) return;
      press = next;
      answer();
    });
  };
  const moved = ["wheel", "touchmove", "keydown"];
  const left = ["popstate", "pagehide"];
  const stop = () => {
    environment.removeEventListener("click", capture, true);
    for (const type of moved) environment.removeEventListener(type, clear, true);
    for (const type of left) environment.removeEventListener(type, clear);
    document.removeEventListener("visibilitychange", onVisibility);
    document.removeEventListener("deception-world:startup-ready", start);
  };
  environment.addEventListener("click", capture, true);
  for (const type of moved)
    environment.addEventListener(type, clear, { capture: true, passive: true });
  for (const type of left) environment.addEventListener(type, clear);
  document.addEventListener("visibilitychange", onVisibility);
  document.addEventListener("deception-world:startup-ready", start);
}

export const EARLY_PRESS_SCRIPT = `(${installEarlyPress.toString()})(window);`;
