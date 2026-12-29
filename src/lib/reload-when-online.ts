/* 再読み込み that never trades a working page for the browser's error page:
   while the browser reports itself offline (`navigator.onLine === false`) a
   reload could only fail, so it waits for the `online` event and reloads
   then. Online (or where the browser does not say), it reloads at once.
   Shared by the auto movie's controller (assembly-movie.ts) and the control's
   fallback while that controller cannot be loaded
   (rexonance-assembly-movie.tsx). */

type ReloadEnvironment = {
  addEventListener: (type: "online", listener: () => void) => void;
  removeEventListener: (type: "online", listener: () => void) => void;
  location?: Pick<Location, "reload">;
  navigator?: Pick<Navigator, "onLine">;
};

/** `request()`: reload now, or once the network is back (asked again
 * meanwhile, it is the same one wait). `cancel()`: a waiting reload is
 * dropped (the control that asked is gone). */
export function createOnlineReload(environment: ReloadEnvironment = window) {
  let waiting = false;
  const connected = () => (environment.navigator ?? globalThis.navigator)?.onLine !== false;
  const cancel = () => {
    if (!waiting) return;
    waiting = false;
    environment.removeEventListener("online", onOnline);
  };
  const reload = () => {
    cancel();
    (environment.location ?? globalThis.location)?.reload();
  };
  function onOnline() {
    // A queued event can arrive after the connection has dropped again.
    if (waiting && connected()) reload();
  }
  const request = () => {
    // A frozen tab may have missed the event. Recheck on every explicit press.
    if (connected()) return reload();
    if (waiting) return;
    waiting = true;
    environment.addEventListener("online", onOnline);
  };
  return { request, cancel };
}
