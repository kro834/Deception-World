/**
 * Pre-paint device profile. DEVICE_PROFILE_SCRIPT is inlined in the head of
 * every route (src/routes/__root.tsx) and runs while the server HTML is
 * parsed, so the document-level device attributes are on <html> at the first
 * paint and never change after hydration:
 * - data-android-renderer: an Android UA, or Samsung Internet in desktop-site
 *   mode or DeX ("X11; Linux x86_64" with a touch screen);
 * - data-one-ui-renderer: Samsung Internet except for Windows (diagnostics
 *   only, no style depends on it);
 * - data-ios18-renderer: iOS/iPadOS 18;
 * - data-touch-layout: reserve space for direct input for the life of
 *   the document, even if the browser drops its touch pointer on pagehide;
 * - data-world-effects="economy": the lightweight renderer;
 * - data-colour-range="wide": the visitor asked for the wide colours
 *   (colour-range.ts); COLOUR_RANGE_SCRIPT opens their rules;
 * - data-native-scroll-progress: reading progress from the compositor
 *   (useWorldMode keeps it in step when reduced motion changes).
 * Written by useWorldMode after hydration they restyled and relaid out the
 * whole document in one forced task (about 250 ms at 4x CPU on a Galaxy
 * profile), and the first paint had none of the Android styling.
 *
 * DEVICE_RULES is shared with the /world boot gate (mirage-boot-gate.js), so
 * the two scripts cannot disagree. It reads `n` (navigator) and declares
 * `apple`, `android`, `oneUi` and `economy`. Its JS twins are in
 * rendering-profile.js; scripts/samsung-internet-profile.test.mjs runs both
 * scripts against them. Keep it ES5: it runs before any polyfill.
 */
// An iPad may request desktop pages. A Mac with both a primary trackpad
// and a touch digitizer can also report multiple touches. Preserve the
// mobile token and the legacy path when pointer information is absent.
// Use the same test before both viewport setup and renderer selection.
export const HYBRID_MAC_RULE = `!/Mobile\\//.test(n.userAgent || "") &&
      window.matchMedia && window.matchMedia("(pointer: fine) and (any-pointer: coarse)").matches`;

export const DEVICE_RULES = `var u = n.userAgent || "";
    var touch = n.maxTouchPoints || 0;
    var mobile = /iPhone|iPad|iPod/.test(u);
    var apple = 0;
    if (mobile || (/Macintosh/.test(u) && touch > 1 && !(${HYBRID_MAC_RULE}))) {
      var safari = u.match(/Version\\/(\\d+)(?:\\.|\\s|$)/);
      var os = mobile ? u.match(/OS (\\d+)(?:_|\\s|;|$)/) : null;
      apple = safari ? Number(safari[1]) : os ? Number(os[1]) : 0;
    }
    var samsung = /SamsungBrowser\\/\\d+/.test(u);
    var android = /Android/i.test(u) || (samsung && /X11; Linux x86_64/.test(u) && touch > 0);
    var oneUi = samsung && !/Windows NT/.test(u);
    var economy = false;
    var parseQuality = function (value) {
      if (value === "high" || value === "lightweight") return { quality: value, revision: 0 };
      if (typeof value === "string") { try { value = JSON.parse(value); } catch (parseError) { return null; } }
      if (value && (value.quality === "high" || value.quality === "lightweight") && typeof value.revision === "number" && isFinite(value.revision)) return value;
      return null;
    };
    var entryQuality = null;
    var savedQuality = null;
    try { entryQuality = parseQuality(window.history.state && window.history.state.deceptionWorldRenderQualityV1); } catch (historyError) {}
    try { savedQuality = parseQuality(window.localStorage.getItem("deception-world:render-quality:v1")); } catch (storageError) {}
    var selectedQuality = entryQuality && (!savedQuality || entryQuality.revision > savedQuality.revision) ? entryQuality : savedQuality;
    var quality = selectedQuality && selectedQuality.quality;
    economy = quality === "lightweight";`;

// The display-p3 rules wait for (color-gamut: p3), which a monitor limited to
// Adobe RGB never matches. For a visitor who chose them, take that one
// condition out of each sheet as it arrives; forced colours and contrast stay.
const COLOUR_RANGE_SCRIPT = `try {
      if (!economy && window.localStorage.getItem("deception-world:colour-range:v1") === "wide") {
        d.setAttribute("data-colour-range", "wide");
        var widen = function (sheet) {
          try {
            for (var i = 0; i < sheet.cssRules.length; i++) {
              var media = sheet.cssRules[i].media;
              if (media && media.mediaText.indexOf("(color-gamut: p3) and ") > -1)
                media.mediaText = media.mediaText.replace("(color-gamut: p3) and ", "");
            }
          } catch (sheetError) {}
        };
        document.addEventListener("load", function (event) {
          if (event.target && event.target.sheet) widen(event.target.sheet);
        }, true);
        document.addEventListener("DOMContentLoaded", function () {
          for (var i = 0; i < document.styleSheets.length; i++) widen(document.styleSheets[i]);
        });
      }
    } catch (rangeError) {}`;

export const DEVICE_PROFILE_SCRIPT = `(function () {
  var d = document.documentElement;
  try {
    var n = navigator;
    ${DEVICE_RULES}
    if (android) d.setAttribute("data-android-renderer", "true");
    if (oneUi) d.setAttribute("data-one-ui-renderer", "true");
    if (apple === 18) d.setAttribute("data-ios18-renderer", "true");
    if (touch > 0 || (window.matchMedia && window.matchMedia("(any-pointer: coarse)").matches))
      d.setAttribute("data-touch-layout", "");
    if (economy) d.setAttribute("data-world-effects", "economy");
    var css = window.CSS;
    var supports = function (property, value) {
      return Boolean(css && css.supports && css.supports(property, value));
    };
    var reduced = Boolean(
      window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches
    );
    var views =
      supports("animation-timeline", "view()") &&
      supports("animation-range", "entry 0% entry 100%");
    if (
      supports("animation-timeline", "scroll(root block)") &&
      !reduced &&
      (android || (apple === 27 && views && !economy))
    )
      d.setAttribute("data-native-scroll-progress", "true");
    ${COLOUR_RANGE_SCRIPT}
  } catch (error) {
    /* Without the profile the page still works; it only loses the tuned styling. */
  }
})();`;
