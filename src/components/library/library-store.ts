import { useSyncExternalStore } from "react";
import {
  addLibraryVisit,
  clearLibrarySaved,
  emptyLibrarySaved,
  LIBRARY_STORAGE_KEY,
  parseLibrarySaved,
  setLibraryBookmark,
  writeLibrarySaved,
  type LibrarySaved,
} from "@/lib/library-storage";

type Snapshot = {
  saved: LibrarySaved;
  ready: boolean;
  error: string;
  canClearUnreadable: boolean;
};
const serverSnapshot: Snapshot = {
  saved: emptyLibrarySaved(),
  ready: false,
  error: "",
  canClearUnreadable: false,
};
let snapshot = serverSnapshot;
const listeners = new Set<() => void>();
function publish(next: Snapshot) {
  snapshot = next;
  listeners.forEach((listener) => listener());
}
function readStorage() {
  let saved: LibrarySaved;
  try {
    saved = parseLibrarySaved(window.localStorage.getItem(LIBRARY_STORAGE_KEY));
  } catch (error) {
    publish({
      saved: emptyLibrarySaved(),
      ready: true,
      error: "保存データを読み込めませんでした。しおり・履歴は表示できません。",
      canClearUnreadable: error instanceof SyntaxError,
    });
    return;
  }
  publish({ saved, ready: true, error: "", canClearUnreadable: false });
}
function onStorage(event: StorageEvent) {
  if (event.key === LIBRARY_STORAGE_KEY || event.key === null) readStorage();
}
// A page restored from the back/forward cache missed other tabs' storage events.
function onPageShow(event: PageTransitionEvent) {
  if (event.persisted) readStorage();
}
function subscribe(listener: () => void) {
  listeners.add(listener);
  if (listeners.size === 1) {
    readStorage();
    window.addEventListener("storage", onStorage);
    window.addEventListener("pageshow", onPageShow);
  }
  return () => {
    listeners.delete(listener);
    if (!listeners.size) {
      window.removeEventListener("storage", onStorage);
      window.removeEventListener("pageshow", onPageShow);
    }
  };
}
export function useLibraryStore() {
  return useSyncExternalStore(
    subscribe,
    () => snapshot,
    () => serverSnapshot,
  );
}
function persist(action: (storage: Storage) => LibrarySaved) {
  try {
    const saved = action(window.localStorage);
    publish({ saved, ready: true, error: "", canClearUnreadable: false });
    return true;
  } catch (error) {
    publish({
      ...snapshot,
      ready: true,
      error:
        error instanceof Error && /しおりは/.test(error.message)
          ? error.message
          : "保存できませんでした。ブラウザーの保存設定・空き容量を確認してください。既存の保存データは変更していません。",
    });
    return false;
  }
}
function update(action: (saved: LibrarySaved) => LibrarySaved) {
  // Re-read before every write so another tab's last successful change is preserved.
  return persist((storage) => writeLibrarySaved(storage, action));
}
export function setBookmark(id: string, active: boolean) {
  return update((saved) => setLibraryBookmark(saved, id, active));
}
export function recordLibraryVisit(id: string) {
  update((saved) => addLibraryVisit(saved, id, Date.now()));
}
export function clearLibraryRecent() {
  return update((saved) => ({ ...saved, recent: [] }));
}
export function clearLibraryBookmarks() {
  return update((saved) => ({ ...saved, bookmarks: [] }));
}
export function clearLibraryAll() {
  return persist(clearLibrarySaved);
}
