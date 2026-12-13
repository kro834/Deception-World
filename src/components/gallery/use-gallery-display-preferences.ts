import { useCallback, useEffect, useRef, useState } from "react";
import {
  DEFAULT_GALLERY_DISPLAY,
  GALLERY_DISPLAY_KEY,
  reconcileGalleryDisplay,
  resetGalleryDisplayPreferences,
  updateGalleryDisplayPreferences,
  type GalleryDisplayPreferences,
  type PendingGalleryDisplay,
} from "./gallery-display-preferences";
import { browserGalleryStorage, watchGalleryPreferences } from "./gallery-preference-storage";

export function useGalleryDisplayPreferences() {
  // SSR and hydration share the same first render; never write defaults on mount.
  const [preferences, setPreferences] =
    useState<GalleryDisplayPreferences>(DEFAULT_GALLERY_DISPLAY);
  const currentRef = useRef<GalleryDisplayPreferences>(DEFAULT_GALLERY_DISPLAY);
  const pendingRef = useRef<PendingGalleryDisplay>(null);
  const [status, setStatus] = useState("");
  const [error, setError] = useState("");

  const read = useCallback(
    (storage: Storage | undefined, patch?: Partial<GalleryDisplayPreferences>) => {
      try {
        if (!storage) return;
        const { saved, pending } = reconcileGalleryDisplay(storage, pendingRef.current, patch);
        pendingRef.current = pending;
        return saved;
      } catch {
        return undefined;
      }
    },
    [],
  );

  useEffect(() => {
    const load = (storage: Storage | undefined, initial = false) => {
      const saved = read(storage);
      if (!saved) {
        setStatus("");
        if (!pendingRef.current)
          setError("保存済みの表示設定を読み込めません。変更はこの画面に反映できます。");
        return;
      }
      if (pendingRef.current === "reset") return;
      const next = { ...saved, ...pendingRef.current };
      if (!pendingRef.current) setError("");
      if (
        next.density === currentRef.current.density &&
        next.background === currentRef.current.background
      )
        return;
      currentRef.current = next;
      setPreferences(next);
      if (!initial && !pendingRef.current) setStatus("別のタブで変更した表示設定を反映しました。");
    };
    load(browserGalleryStorage(), true);
    return watchGalleryPreferences([GALLERY_DISPLAY_KEY], (storage) => load(storage));
  }, [read]);

  const update = useCallback(
    (patch: Partial<GalleryDisplayPreferences>) => {
      const storage = browserGalleryStorage();
      const previous = pendingRef.current;
      // Retry a local undo, but do not replay it later if the read already confirmed it.
      const retry =
        previous === "reset" || (previous && Object.keys(patch).some((key) => key in previous));
      const saved = read(storage, patch);
      const pending = pendingRef.current;
      // A successful read has already checked the new edit against the saved fields.
      const changes = {
        ...(pending === "reset" ? DEFAULT_GALLERY_DISPLAY : pending),
        ...(saved ? {} : patch),
      };
      const result =
        saved && !pending && !retry
          ? { saved: true, preferences: saved }
          : updateGalleryDisplayPreferences(
              saved ? storage : undefined,
              saved ?? currentRef.current,
              changes,
            );
      pendingRef.current = result.saved || !Object.keys(changes).length ? null : changes;
      currentRef.current = result.preferences;
      setPreferences(result.preferences);
      setStatus(
        result.saved && (pending || retry) ? "表示設定をこのブラウザーに保存しました。" : "",
      );
      setError(result.saved ? "" : "この画面には反映しましたが、表示設定を保存できませんでした。");
    },
    [read],
  );

  const reset = useCallback(() => {
    const result = resetGalleryDisplayPreferences(browserGalleryStorage());
    // A failed reset still represents an explicit choice for both fields.
    pendingRef.current = result.saved ? null : "reset";
    currentRef.current = result.preferences;
    setPreferences(result.preferences);
    setStatus(result.saved ? "表示設定を標準に戻しました。" : "");
    setError(
      result.saved ? "" : "この画面は標準に戻しましたが、保存済みの設定を削除できませんでした。",
    );
  }, []);

  return { preferences, update, reset, status, error };
}
