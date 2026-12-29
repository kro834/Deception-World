(() => {
  "use strict";

  // The original img remains the source of truth for the artwork and its
  // discussion identity. This layer owns only waiting and recovery UI.
  const loadingHintDelay = 700;
  const retryOfferDelay = 8_000;
  const retrySources = new WeakMap();
  let retrySerial = 0;

  const createRetrySource = (source) => {
    const url = new URL(source);
    url.searchParams.set("dw-image-retry", `${performance.timeOrigin}-${++retrySerial}`);
    return url.href;
  };

  function watchArtwork(image, mount, focusTarget, automaticRetries) {
    const source = image.getAttribute("src");
    if (!source) return null;

    const original = new URL(source, document.baseURI).href;
    const busySurface = image.closest(".art-trigger") ?? mount;
    let retryButton;
    let spinner;
    let hintTimer;
    let retryTimer;
    let pendingReconnect;
    let pending = false;
    let disposed = false;
    let canRetry = false;

    const current = () => !disposed && image.getAttribute("src") === source;
    const clearTimers = () => {
      window.clearTimeout(hintTimer);
      window.clearTimeout(retryTimer);
      spinner?.remove();
      spinner = undefined;
    };
    const setBusy = (busy) => {
      if (busy) busySurface.setAttribute("aria-busy", "true");
      else busySurface.removeAttribute("aria-busy");
    };
    const restoreFocus = () => {
      if (document.activeElement === retryButton) focusTarget?.focus({ preventScroll: true });
    };
    const showRetry = () => {
      if (!retryButton) {
        retryButton = document.createElement("button");
        retryButton.type = "button";
        retryButton.className = "archive-art-retry";
        retryButton.textContent = "画像を再読み込み";
        retryButton.addEventListener("click", () => {
          if (canRetry && navigator.onLine !== false) retry();
        });
        mount.append(retryButton);
      }
      retryButton.hidden = false;
      updateAvailability();
      const candidates = pendingReconnect;
      pendingReconnect = undefined;
      if (candidates && navigator.onLine !== false) reconnect(candidates);
    };
    const updateAvailability = () => {
      if (retryButton) {
        retryButton.setAttribute("aria-disabled", String(!canRetry || navigator.onLine === false));
      }
    };
    const waitForArt = () => {
      clearTimers();
      pending = true;
      canRetry = false;
      setBusy(true);
      delete image.dataset.archiveArt;
      updateAvailability();
      hintTimer = window.setTimeout(() => {
        if (!current() || !pending) return;
        image.dataset.archiveArt = "loading";
        if (retryButton && !retryButton.hidden) return;
        // Both archive skins reserve the trigger's pseudo-elements for focus.
        spinner = document.createElement("span");
        spinner.className = "archive-art-wait";
        spinner.setAttribute("aria-hidden", "true");
        busySurface.append(spinner);
      }, loadingHintDelay);
      retryTimer = window.setTimeout(() => {
        if (!current() || !pending) return;
        clearTimers();
        pending = false;
        canRetry = true;
        setBusy(false);
        showRetry();
      }, retryOfferDelay);
    };
    const retry = (candidate = createRetrySource(original)) => {
      if (!current()) return;
      waitForArt();
      // Safari can reuse the failed request when the exact URL is assigned
      // again. Keep src for the archive's artwork identity and pick a fresh
      // request for the same file through srcset.
      retrySources.set(image, candidate);
      image.setAttribute("srcset", candidate);
    };
    const settle = () => {
      const expected = retrySources.get(image) ?? original;
      if (!current() || !image.complete || (image.currentSrc && image.currentSrc !== expected)) {
        return;
      }
      clearTimers();
      pending = false;
      setBusy(false);
      if (image.naturalWidth > 0) {
        pendingReconnect = undefined;
        canRetry = false;
        delete image.dataset.archiveArt;
        restoreFocus();
        if (retryButton) retryButton.hidden = true;
      } else {
        canRetry = true;
        image.dataset.archiveArt = "error";
        showRetry();
      }
    };
    const reconnect = (candidates) => {
      updateAvailability();
      if (navigator.onLine === false || automaticRetries.has(original) || !current()) return;
      // Let the original finish first. If it stalls or fails later, there
      // may be no second online event. Keep the URL shared with the lightbox.
      if (pending) {
        // Join a newly opened lightbox, or reuse the retry it already issued.
        if (!pendingReconnect?.has(original)) pendingReconnect = candidates;
        return;
      }
      if (!canRetry) return;
      automaticRetries.add(original);
      if (!candidates.has(original)) candidates.set(original, createRetrySource(original));
      retry(candidates.get(original));
    };
    image.addEventListener("load", settle);
    image.addEventListener("error", settle);
    if (image.complete) settle();
    else waitForArt();

    return {
      source,
      reconnect,
      updateAvailability,
      dispose() {
        disposed = true;
        clearTimers();
        image.removeEventListener("load", settle);
        image.removeEventListener("error", settle);
        delete image.dataset.archiveArt;
        setBusy(false);
        retryButton?.remove();
      },
    };
  }

  function start() {
    const root = document.querySelector('[id$="saga-forms-performance-v5"]');
    const lightbox = root?.querySelector(".image-lightbox");
    const lightboxImage = lightbox?.querySelector(".lightbox-image");
    if (!root || !lightbox || !lightboxImage) return;

    const images = new Map(
      [...root.querySelectorAll(".form-detail .art-trigger .form-art")].map((image) => [
        image.closest(".form-detail").id.split("saga-detail-").at(-1),
        image,
      ]),
    );
    // At most one automatic retry per original and surface for this document.
    // Further retries require a deliberate press after a failure or timeout.
    const detailRetries = new Set();
    const lightboxRetries = new Set();
    let detail;
    let enlarged;
    let selectedImage;

    const selectDetail = () => {
      const next = images.get(root.dataset.activeForm);
      if (next === selectedImage) return;
      detail?.dispose();
      selectedImage = next;
      detail = next && watchArtwork(
        next,
        next.closest(".detail-overview"),
        next.closest(".art-trigger"),
        detailRetries,
      );
    };
    const selectLightbox = (records) => {
      const reopened = records.some(({ target, attributeName }) =>
        target === lightbox && attributeName === "open");
      const source = lightboxImage.getAttribute("src");
      if (!reopened && source === enlarged?.source) return;
      enlarged?.dispose();
      // The lightbox reuses one img even when a different form opens.
      // Remove the old choice before its late request can affect this opening.
      if (retrySources.delete(lightboxImage)) lightboxImage.removeAttribute("srcset");
      enlarged = lightbox.open && source ? watchArtwork(
        lightboxImage,
        lightbox.querySelector(".lightbox-image-wrap"),
        lightbox.querySelector(".lightbox-close"),
        lightboxRetries,
      ) : null;
    };

    new MutationObserver(selectDetail).observe(root, {
      attributes: true,
      attributeFilter: ["data-active-form"],
    });
    const lightboxObserver = new MutationObserver(selectLightbox);
    lightboxObserver.observe(lightbox, { attributes: true, attributeFilter: ["open"] });
    lightboxObserver.observe(lightboxImage, { attributes: true, attributeFilter: ["src"] });

    window.addEventListener("online", () => {
      const candidates = new Map();
      detail?.reconnect(candidates);
      enlarged?.reconnect(candidates);
    });
    window.addEventListener("offline", () => {
      detail?.updateAvailability();
      enlarged?.updateAvailability();
    });
    selectDetail();
    selectLightbox([]);
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => window.requestAnimationFrame(start), { once: true });
  } else {
    window.requestAnimationFrame(start);
  }
})();
