import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { GALLERY_FAVORITES_KEY } from "./gallery-discovery";
import { GALLERY_FEATURE_KEY } from "./gallery-feature";
import {
  changeGalleryPersonalFavorite,
  changeGalleryPersonalFeature,
  createGalleryPersonalPreferences,
  readGalleryPersonalPreferences,
} from "./gallery-personal-preferences";
import { browserGalleryStorage, watchGalleryPreferences } from "./gallery-preference-storage";

export function useGalleryPersonalPreferences(artworkIds: readonly string[]) {
  const [preferences, setPreferences] = useState(createGalleryPersonalPreferences);
  const [featureResolved, setFeatureResolved] = useState(false);
  const currentRef = useRef(preferences);
  const loadedRef = useRef(false);

  useLayoutEffect(() => {
    const load = (storage: Storage | undefined, key: string | null) => {
      const read = readGalleryPersonalPreferences(storage, currentRef.current, artworkIds, key);
      // The first read restores the saved choice; it is not a change to announce.
      const next = loadedRef.current
        ? read
        : { ...read, featureStatus: currentRef.current.featureStatus };
      loadedRef.current = true;
      currentRef.current = next;
      setPreferences(next);
    };
    load(browserGalleryStorage(), null);
    setFeatureResolved(true);
    return watchGalleryPreferences([GALLERY_FAVORITES_KEY, GALLERY_FEATURE_KEY], load);
  }, [artworkIds]);

  const changeFavorite = useCallback(
    (id: string) => {
      const next = changeGalleryPersonalFavorite(
        browserGalleryStorage(),
        currentRef.current,
        id,
        artworkIds,
      );
      // Update synchronously so repeated actions do not depend on a completed render.
      currentRef.current = next;
      setPreferences(next);
    },
    [artworkIds],
  );
  const changeFeature = useCallback(
    (id: string | null) => {
      const next = changeGalleryPersonalFeature(
        browserGalleryStorage(),
        currentRef.current,
        id,
        artworkIds,
      );
      currentRef.current = next;
      setPreferences(next);
      return next;
    },
    [artworkIds],
  );

  return {
    featureResolved,
    favorites: preferences.favorites,
    featuredId: preferences.featuredId,
    featurePending: preferences.featurePending,
    favoriteStatus: preferences.favoriteStatus,
    favoriteError: preferences.favoriteError,
    featureStatus: preferences.featureStatus,
    featureError: preferences.featureError,
    changeFavorite,
    changeFeature,
  };
}
