import { createContext } from "react";

export type ZeusButtonSettings = {
  readonly enabled: boolean;
  setEnabled: (enabled: boolean) => void;
  /** Only on the shared object below, which stays the same while `enabled` changes. */
  subscribe?: (notify: () => void) => () => void;
};

export const ZEUS_BUTTON_ENABLED_KEY = "deception-world:zeus-button-enabled";

/* The switch's state for the whole visit, in one object that never changes.
   The provider sits above every route, and a context value that changes there
   makes React throw away each Suspense boundary below that is still server
   HTML, with nothing in the console. A saved OFF did that on every load: it
   swapped the dashboard on "/" for its fallback links, and cut /world from
   50,400px to 11,900px by replacing the annex's five chapters with their
   headings. Readers subscribe to this object instead (zeus-button-toggle.tsx,
   the host in __root.tsx). */
export function createZeusButtonSettings() {
  let enabled = true;
  const listeners = new Set<() => void>();
  const apply = (next: boolean) => {
    if (next === enabled) return;
    enabled = next;
    listeners.forEach((notify) => notify());
  };
  return {
    get enabled() {
      return enabled;
    },
    setEnabled(next: boolean) {
      apply(next);
      try {
        window.localStorage.setItem(ZEUS_BUTTON_ENABLED_KEY, String(next));
      } catch {
        /* Session state still applies when localStorage is unavailable. */
      }
    },
    subscribe(notify: () => void) {
      listeners.add(notify);
      return () => {
        listeners.delete(notify);
      };
    },
    /** Read the saved choice once the page is up, then follow other tabs. */
    watch() {
      try {
        apply(window.localStorage.getItem(ZEUS_BUTTON_ENABLED_KEY) !== "false");
      } catch {
        apply(true);
      }
      // The switch flipped in another tab applies here too.
      const onStorage = (event: StorageEvent) => {
        if (event.key !== null && event.key !== ZEUS_BUTTON_ENABLED_KEY) return;
        apply(event.newValue !== "false");
      };
      window.addEventListener("storage", onStorage);
      return () => window.removeEventListener("storage", onStorage);
    },
  };
}

export type SharedZeusButtonSettings = ReturnType<typeof createZeusButtonSettings>;

export const sharedZeusButtonContext =
  typeof createContext === "function" ? createContext<ZeusButtonSettings | null>(null) : null;
