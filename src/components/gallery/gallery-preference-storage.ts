export function browserGalleryStorage(): Storage | undefined {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}

/** Notifications can arrive late or be missed while the page is in the back/forward cache. */
export function watchGalleryPreferences(
  keys: readonly string[],
  load: (storage: Storage | undefined, key: string | null) => void,
) {
  const onStorage = (event: StorageEvent) => {
    if (event.key !== null && !keys.includes(event.key)) return;
    const storage = browserGalleryStorage();
    try {
      if (!storage || event.storageArea !== storage) return;
    } catch {
      return;
    }
    load(storage, event.key);
  };
  const onPageShow = (event: PageTransitionEvent) => {
    if (event.persisted) load(browserGalleryStorage(), null);
  };
  window.addEventListener("storage", onStorage);
  window.addEventListener("pageshow", onPageShow);
  return () => {
    window.removeEventListener("storage", onStorage);
    window.removeEventListener("pageshow", onPageShow);
  };
}
