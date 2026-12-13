// Route heads need the same original URLs as the optional preloader.
// Keep this module independent of suit data, portrait maps and image decoding.
export const WORLD_ENTER_ASSETS = ["/deception-world-poster-delivery.webp"] as const;

// The Dream Chapter's hero art (poster 05) and title logo as delivered
// (WebP copies of the supplied JPEGs, scripts/build-card-variants.mjs). The
// entry warm-up and hero preload select the same responsive files as the cover.
// The full delivery URLs stay available for large screens and projection.
export const DREAM_CHAPTER_HERO_ART = "/dream-chapter-poster-05-delivery.webp";
export const DREAM_CHAPTER_LOGO = "/dream-chapter-logo-delivery.webp";
