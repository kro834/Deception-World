import {
  DRIVER_BOX,
  UNITAS_DRIVER,
  UNITAS_FILM,
  UNITAS_FILM_SMALL,
} from "./meta-unitas-driver-assets.js";

const FPS = 60;
const LAST = 13 * FPS - 1;

// The same assembly clock drives touch, reverse scroll, movie playback and
// laboratory seeks. Never request the MP4 end time (empty on some decoders).
export function unitasFilmFrame(progress: number) {
  return Math.round(Math.max(0, Math.min(1, progress)) * LAST);
}

/** One seek in flight. Keep displaying the last decoded frame while the next
 * GOP loads, without building up a queue during a fling. */
export function scrubUnitasFilm(
  video: HTMLVideoElement,
  present: (frame: number) => void,
  fallback: () => void,
) {
  let wanted = 0;
  let pending = -1;
  let decoded = -1;
  let closed = false;
  function seek() {
    if (closed || video.readyState < 1 || pending >= 0 || wanted === decoded) return;
    if (wanted === 0 && video.currentTime === 0) {
      if (video.readyState >= 2) {
        decoded = 0;
        present(0);
      }
      return;
    }
    pending = wanted;
    try {
      // Aim just inside the sample, not at a rounded boundary.
      video.currentTime = (pending + 0.25) / FPS;
    } catch {
      fail();
    }
  }
  function ready() {
    if (closed || video.seeking || video.readyState < 2) return;
    if (pending >= 0) {
      decoded = pending;
      pending = -1;
      present(decoded);
    }
    seek();
  }
  function fail() {
    if (closed) return;
    close();
    fallback();
  }
  function close() {
    if (closed) return;
    closed = true;
    video.removeEventListener("loadedmetadata", seek);
    video.removeEventListener("loadeddata", ready);
    video.removeEventListener("seeked", ready);
    video.removeEventListener("error", fail);
    video.removeAttribute("src");
    video.load();
  }
  video.addEventListener("loadedmetadata", seek);
  video.addEventListener("loadeddata", ready);
  video.addEventListener("seeked", ready);
  video.addEventListener("error", fail);
  return {
    move(frame: number) {
      wanted = frame;
      seek();
    },
    close,
  };
}

/** A server can legitimately ignore Range. Chromium then decodes the opening
 * sample but can silently clamp every subsequent seek to zero. Request two
 * bytes first: native streaming for a partial response, or turn the *same*
 * full response into a seekable local URL. Never download the movie twice. */
export function attachUnitasFilm(video: HTMLVideoElement, src: string, request: typeof fetch) {
  const controller = new AbortController();
  let objectURL: string | undefined;
  const { signal } = controller;
  void request(src, { headers: { Range: "bytes=0-1" }, signal })
    .then(async (response) => {
      if (signal.aborted) return;
      if (response.status === 206) {
        // Discard only the two-byte probe. The media element will select
        // the rest of the ranges as its playhead moves.
        void response.body?.cancel().catch(() => {});
        video.src = src;
      } else if (response.status === 200) {
        const film = await response.blob();
        if (signal.aborted) return;
        objectURL = URL.createObjectURL(film);
        video.src = objectURL;
      }
    })
    .catch(() => {
      // An offline visit still has the registered static driver.
    });
  return () => {
    controller.abort();
    if (objectURL) URL.revokeObjectURL(objectURL);
    objectURL = undefined;
  };
}

export function mountUnitasDriver(runway: HTMLElement, invalidate: () => void) {
  const doc = runway.ownerDocument;
  const win = doc.defaultView;
  if (!win) return null;
  const detail = runway.querySelector<HTMLCanvasElement>(".mus-driver-detail");
  const surface = detail ?? doc.createElement("canvas");
  const paint = surface.getContext("2d");
  if (!paint) return null;
  const { x, y, width, height } = DRIVER_BOX;
  const w = (surface.width = width * (detail && win.innerWidth > 1099 ? 4 : 2));
  const h = (surface.height = (height * w) / width);
  const plate = runway.querySelector<HTMLImageElement>(".rzn-driver-standin") ?? new win.Image();
  let dirty = true;
  let silver = false;
  let sample: HTMLCanvasElement | null = null;
  let previousMix = -1;
  const refresh = () => {
    dirty = true;
    invalidate();
  };
  plate.addEventListener("load", refresh);
  if (!plate.src) plate.src = UNITAS_DRIVER;
  plate.loading = "eager";

  // The short route transition uses the actual finished still. No movie
  // download on intent, in the transition, or on a still-only visit.
  const video = doc.createElement("video");
  let scrub: ReturnType<typeof scrubUnitasFilm> | undefined;
  let detach: (() => void) | undefined;
  const connection = (win.navigator as Navigator & { connection?: { saveData?: boolean } })
    .connection;
  if (!runway.closest(".mus-entry") && !connection?.saveData && video.canPlayType("video/mp4")) {
    video.muted = true;
    video.playsInline = true;
    video.preload = "auto";
    // Save the sample *before* the next seek resets readyState. In particular
    // don't splice the completed still between frames during a fast scroll.
    scrub = scrubUnitasFilm(
      video,
      () => {
        sample ??= Object.assign(doc.createElement("canvas"), { width: w, height: h });
        const buffer = sample.getContext("2d");
        if (!buffer) {
          sample = null;
          return;
        }
        buffer.drawImage(video, 0, 0, w, h);
        refresh();
      },
      () => {
        // The static driver has taken over, so no later seek will use the film.
        detach?.();
        detach = undefined;
        sample = null;
        refresh();
      },
    );
    const src = detail && win.innerWidth > 1099 ? UNITAS_FILM : UNITAS_FILM_SMALL;
    detach = attachUnitasFilm(video, src, win.fetch.bind(win));
  }

  function draw(context: CanvasRenderingContext2D, progress: number, form?: string) {
    scrub?.move(unitasFilmFrame(progress));
    if (!plate.complete || !plate.naturalWidth || !paint) return;
    // The last 180ms of the source is the same locked housing and completed
    // rotor. Ease into the supplied still there, never at the form hand-off.
    const mix = Math.max(0, Math.min(1, (progress - 0.986) / 0.014));
    const platinum = form === "ultra";
    if (dirty || silver !== platinum || mix !== previousMix) {
      silver = platinum;
      previousMix = mix;
      dirty = false;
      const movie = mix < 1 ? sample : null;
      const k = plate.naturalWidth / 693;
      const stamp = () => paint.drawImage(plate, x * k, y * k, width * k, height * k, 0, 0, w, h);
      paint.clearRect(0, 0, w, h);
      paint.save();
      if (movie) {
        paint.drawImage(movie, 0, 0);
        paint.globalAlpha = mix;
      }
      if (!movie || mix > 0) stamp();
      paint.globalAlpha = 1;
      if (silver) {
        // Luminosity comes from the original movie, including the dark
        // grooves. Colour only this instrument, never the iridescent suit.
        paint.globalCompositeOperation = "color";
        paint.fillStyle = "#e2ebfa";
        paint.fillRect(0, 0, w, h);
        paint.globalCompositeOperation = "screen";
        const light = paint.createRadialGradient(
          w * 0.5,
          h * 0.535,
          0,
          w * 0.5,
          h * 0.535,
          w * 0.38,
        );
        light.addColorStop(0, "rgba(255,255,255,.38)");
        light.addColorStop(0.33, "rgba(213,232,255,.14)");
        light.addColorStop(1, "rgba(202,223,255,0)");
        paint.fillStyle = light;
        paint.fillRect(0, 0, w, h);
      }
      if (movie || silver) {
        paint.globalCompositeOperation = "destination-in";
        stamp();
      }
      paint.restore();
    }

    context.save();
    context.globalCompositeOperation = "source-over";
    context.globalAlpha = 1;
    context.drawImage(surface, x, y, width, height);
    context.restore();
  }
  return {
    draw,
    release() {
      plate.removeEventListener("load", refresh);
      scrub?.close();
      detach?.();
      if (sample) sample.width = sample.height = 0;
      sample = null;
      surface.width = surface.height = 0;
    },
  };
}
