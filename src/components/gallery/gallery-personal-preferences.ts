import {
  GALLERY_FAVORITES_KEY,
  readGalleryFavoriteList,
  type GalleryFavorites,
} from "./gallery-discovery.ts";
import {
  GALLERY_FEATURE_KEY,
  readGalleryFeature,
  saveGalleryFeature,
} from "./gallery-feature.ts";

type PersonalStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

export type GalleryPersonalPreferences = {
  favorites: GalleryFavorites;
  favoriteIntents: Readonly<Record<string, boolean>>;
  favoriteStatus: string;
  favoriteError: string;
  featuredId: string | null;
  featurePending: boolean;
  featureStatus: string;
  featureError: string;
};

const FAVORITE_UNSAVED =
  "お気に入りはこの画面に反映しましたが、保存できませんでした。再読み込みすると変更が失われる場合があります。";
const FEATURE_UNSAVED =
  "トップ作品はこの画面に反映しましたが、保存できませんでした。再読み込みすると変更が失われる場合があります。";

export function createGalleryPersonalPreferences(): GalleryPersonalPreferences {
  return {
    favorites: [],
    favoriteIntents: {},
    favoriteStatus: "",
    favoriteError: "",
    featuredId: null,
    featurePending: false,
    featureStatus: "",
    featureError: "",
  };
}

function applyFavoriteIntents(
  favorites: GalleryFavorites,
  intents: GalleryPersonalPreferences["favoriteIntents"],
): GalleryFavorites {
  const next = new Set(favorites);
  for (const [id, wanted] of Object.entries(intents)) {
    if (wanted) next.add(id);
    else next.delete(id);
  }
  return [...next];
}

function reconcileFavorites(
  storage: PersonalStorage,
  current: GalleryPersonalPreferences,
  artworkIds: readonly string[],
) {
  const list = readGalleryFavoriteList(storage, artworkIds, true);
  const favoriteIntents = { ...current.favoriteIntents };
  if (list.complete) {
    for (const [id, wanted] of Object.entries(favoriteIntents)) {
      if (list.favorites.includes(id) === wanted) delete favoriteIntents[id];
    }
  }
  return { ...list, favoriteIntents };
}

/** Read only the changed key; keep local choices until the saved value confirms them. */
export function readGalleryPersonalPreferences(
  storage: PersonalStorage | undefined,
  current: GalleryPersonalPreferences,
  artworkIds: readonly string[],
  key: string | null = null,
): GalleryPersonalPreferences {
  let next = { ...current };
  if (key === null || key === GALLERY_FAVORITES_KEY) {
    try {
      if (!storage) throw new Error("Personal storage unavailable");
      const saved = reconcileFavorites(storage, current, artworkIds);
      const favorites = applyFavoriteIntents(saved.favorites, saved.favoriteIntents);
      next = {
        ...next,
        favorites,
        favoriteIntents: saved.favoriteIntents,
        favoriteStatus:
          favorites.length !== current.favorites.length ||
          favorites.some((id, index) => id !== current.favorites[index])
            ? ""
            : current.favoriteStatus,
        favoriteError: Object.keys(saved.favoriteIntents).length ? FAVORITE_UNSAVED : "",
      };
    } catch {
      next.favoriteStatus = "";
      next.favoriteError = Object.keys(current.favoriteIntents).length
        ? FAVORITE_UNSAVED
        : "保存済みのお気に入りを読み込めません。変更はこの画面に反映できます。";
    }
  }
  if (key === null || key === GALLERY_FEATURE_KEY) {
    try {
      if (!storage) throw new Error("Personal storage unavailable");
      // Invalid identifiers fall back to null, but cannot confirm a failed removal.
      const featuredId = current.featurePending
        ? storage.getItem(GALLERY_FEATURE_KEY)
        : readGalleryFeature(storage, artworkIds);
      if (current.featurePending && featuredId !== current.featuredId) return next;
      next = {
        ...next,
        featuredId,
        featurePending: false,
        featureStatus:
          featuredId !== current.featuredId
            ? "保存済みのトップ作品を反映しました。"
            : current.featureStatus,
        featureError: "",
      };
    } catch {
      next.featureStatus = "";
      next.featureError = current.featurePending
        ? FEATURE_UNSAVED
        : "保存済みのトップ作品を読み込めません。変更はこの画面に反映できます。";
    }
  }
  return next;
}

/** Merge local membership intents into the latest persisted list before writing. */
export function changeGalleryPersonalFavorite(
  storage: PersonalStorage | undefined,
  current: GalleryPersonalPreferences,
  id: string,
  artworkIds: readonly string[],
): GalleryPersonalPreferences {
  if (!artworkIds.includes(id)) {
    return {
      ...current,
      favoriteStatus: "",
      favoriteError: "作品を確認できないため、お気に入りを変更できませんでした。",
    };
  }
  let saved;
  try {
    if (storage) saved = reconcileFavorites(storage, current, artworkIds);
  } catch {
    // Without a successful read, writing a fallback list could erase saved favorites.
  }
  // Another tab may already have made the change offered by the visible control.
  const base = saved ?? current;
  const wanted = !current.favorites.includes(id);
  const favoriteIntents = { ...base.favoriteIntents };
  // An absent key confirms only an explicit undo of this tab's pending addition.
  const undoToDefault = saved?.missing && current.favoriteIntents[id] === true && !wanted;
  if (undoToDefault || (saved?.complete && saved.favorites.includes(id) === wanted))
    delete favoriteIntents[id];
  else favoriteIntents[id] = wanted;
  const favorites = applyFavoriteIntents(base.favorites, favoriteIntents);
  try {
    if (!storage || !saved) throw new Error("Personal storage unavailable");
    // An explicit undo still tries to write, even if it leaves no pending intent.
    const changed = id in current.favoriteIntents || Object.keys(favoriteIntents).length > 0;
    if (changed) storage.setItem(GALLERY_FAVORITES_KEY, JSON.stringify(favorites));
    return {
      ...current,
      favorites,
      favoriteIntents: {},
      favoriteStatus: changed ? "お気に入りをこのブラウザーに保存しました。" : "",
      favoriteError: "",
    };
  } catch {
    return {
      ...current,
      favorites,
      favoriteIntents,
      favoriteStatus: "",
      favoriteError: FAVORITE_UNSAVED,
    };
  }
}

export function changeGalleryPersonalFeature(
  storage: PersonalStorage | undefined,
  current: GalleryPersonalPreferences,
  id: string | null,
  artworkIds: readonly string[],
): GalleryPersonalPreferences {
  if (id !== null && !artworkIds.includes(id)) {
    return {
      ...current,
      featureStatus: "",
      featureError: "作品を確認できないため、トップ作品を変更できませんでした。",
    };
  }
  try {
    if (!storage) throw new Error("Personal storage unavailable");
    saveGalleryFeature(storage, id, artworkIds);
    return {
      ...current,
      featuredId: id,
      featurePending: false,
      featureStatus: id
        ? "トップ作品を保存しました。自分の表示だけに反映されます。"
        : "トップ作品を初期設定に戻しました。",
      featureError: "",
    };
  } catch {
    return {
      ...current,
      featuredId: id,
      featurePending: true,
      featureStatus: "",
      featureError: FEATURE_UNSAVED,
    };
  }
}
