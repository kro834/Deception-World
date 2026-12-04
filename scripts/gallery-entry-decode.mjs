// Playwright serializes this function into each new document before application code.
export function observeGalleryDecode(activeConfirmation = false) {
  const events = [];
  window.__galleryDecode = events;
  const prototype = HTMLImageElement.prototype;
  const decode = prototype.decode;
  const probes = new WeakMap();
  const sourceOf = (img) => img.currentSrc || img.getAttribute("src") || "";

  function roleOf(img, src) {
    if (/\/stickers\/sticker-\d+\.webp(?:$|\?)/.test(src)) return "sticker";
    if (img.closest(".gallery-feature-open") || window.__galleryEntryPrint?.image === img)
      return "artwork";
    if (img.closest(".gallery-viewer")) return "viewer";
    return null;
  }

  function record(img, src, role, source, startedAt, promise) {
    const declaredSource = img.getAttribute("src");
    const declaredSet = img.srcset;
    const event = {
      src: new URL(src, document.baseURI).href,
      role,
      source,
      startedAt,
      timeOrigin: performance.timeOrigin,
      decodedAt: null,
      status: "pending",
    };
    events.push(event);
    promise.then(
      () => {
        event.decodedAt = performance.now();
        if (img.getAttribute("src") === declaredSource && img.srcset === declaredSet) {
          event.src = new URL(sourceOf(img), document.baseURI).href;
          event.status = "decoded";
        } else {
          event.status = "source-changed";
        }
      },
      (error) => {
        event.endedAt = performance.now();
        event.status = error?.name || "rejected";
      },
    );
  }

  prototype.decode = function (...args) {
    const startedAt = performance.now();
    const promise = decode.apply(this, args);
    const src = sourceOf(this);
    const role = roleOf(this, src);
    if (role && src) record(this, src, role, "application", startedAt, promise);
    return promise;
  };

  if (!activeConfirmation) return;
  function confirmLoaded(img) {
    if (!(img instanceof HTMLImageElement) || !img.complete || !img.naturalWidth) return;
    const src = sourceOf(img);
    const role = roleOf(img, src);
    if (!role || !src || probes.get(img) === src) return;
    probes.set(img, src);
    const startedAt = performance.now();
    record(img, src, role, "post-load-probe", startedAt, decode.call(img));
  }

  document.addEventListener("load", (event) => confirmLoaded(event.target), true);
  document.addEventListener(
    "DOMContentLoaded",
    () => {
      for (const img of document.querySelectorAll(
        ".gallery-feature-open img, .gallery-curtain-stickers img",
      )) {
        confirmLoaded(img);
      }
    },
    { once: true },
  );
}
