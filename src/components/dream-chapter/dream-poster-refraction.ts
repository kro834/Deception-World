// The actual responsive poster is the texture. This lens never screenshots the
// page, fetches another copy of the artwork, or changes the control layout.
const OVERSCAN = 17;
const MAX_LENS_PIXELS = 12_000;
const noCleanup = () => {};

export function posterImageFit(
  width: number,
  height: number,
  naturalWidth: number,
  naturalHeight: number,
  fit: string,
  position: string,
) {
  const xScale = width / naturalWidth;
  const yScale = height / naturalHeight;
  const scale = fit === "cover" ? Math.max(xScale, yScale) : Math.min(xScale, yScale);
  const dimension = (space: number, token = "50%") => {
    if (token.endsWith("%")) return (space * Number.parseFloat(token)) / 100;
    if (token.endsWith("px")) return Number.parseFloat(token);
    return space / 2;
  };
  const w = fit === "fill" ? width : naturalWidth * scale;
  const h = fit === "fill" ? height : naturalHeight * scale;
  const [x, y] = position.split(/\s+/);
  return { x: dimension(width - w, x), y: dimension(height - h, y), w, h };
}

export function seatPosterLens(
  origin: { x: number; y: number; width: number; height: number },
  art: { left: number; top: number; right: number; bottom: number },
  inset = 8,
) {
  const upperX = art.right - origin.width - inset;
  const upperY = art.bottom - origin.height - inset;
  if (upperX < art.left + inset || upperY < art.top + inset) return null;
  return {
    x: Math.max(art.left + inset, Math.min(upperX, origin.x)),
    y: Math.max(art.top + inset, Math.min(upperY, origin.y)),
  };
}

export function refractPosterGlass(
  source: Uint8ClampedArray,
  output: Uint8ClampedArray,
  width: number,
  height: number,
) {
  const radius = Math.min(width, height) / 2;
  const rimWidth = Math.max(1, height * 0.145);
  const strength = Math.min(12, height * 0.27);
  const sourceWidth = width + OVERSCAN * 2;
  const sourceHeight = height + OVERSCAN * 2;
  const at = (x: number, y: number) =>
    4 *
    (Math.min(sourceHeight - 1, Math.max(0, Math.round(y + OVERSCAN))) * sourceWidth +
      Math.min(sourceWidth - 1, Math.max(0, Math.round(x + OVERSCAN))));

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const qx = x + 0.5 - width / 2;
      const qy = y + 0.5 - height / 2;
      const dx = qx - Math.max(radius - width / 2, Math.min(width / 2 - radius, qx));
      const length = Math.hypot(dx, qy) || 0.001;
      const edge = length - radius;
      const j = 4 * (y * width + x);
      if (edge >= 0.5) {
        output[j + 3] = 0;
        continue;
      }

      const rim = Math.exp(Math.min(edge, 0) / rimWidth);
      const nx = dx / length;
      const ny = qy / length;
      const u = x - qx * 0.035 - nx * strength * rim;
      const v = y - qy * 0.07 - ny * strength * rim;
      const blur = height * (0.028 + rim * 0.025);
      const center = at(u, v);
      const left = at(u - blur, v);
      const right = at(u + blur, v);
      const top = at(u, v - blur);
      const bottom = at(u, v + blur);
      const split = rim * 1.3;
      const warm = at(u - nx * split, v - ny * split);
      const cool = at(u + nx * split, v + ny * split);
      for (let rgb = 0; rgb < 3; rgb += 1) {
        const fringe = rgb === 0 ? warm : rgb === 2 ? cool : center;
        output[j + rgb] =
          source[center + rgb] * 0.27 +
          source[fringe + rgb] * 0.17 +
          (source[left + rgb] + source[right + rgb] + source[top + rgb] + source[bottom + rgb]) *
            0.14;
      }
      output[j + 3] = Math.min(1, 0.5 - edge) * 255;
    }
  }
}

export function installPosterRefraction(page: HTMLElement, motion: MediaQueryList) {
  const figure = page.querySelector<HTMLElement>(".dream-poster-current");
  const controls = figure?.querySelector<HTMLElement>(".dream-poster-hud-step");
  if (!figure || !controls) return noCleanup;
  const canvas = document.createElement("canvas");
  const texture = document.createElement("canvas");
  const display = canvas.getContext("2d");
  const sample = texture.getContext("2d", { willReadFrequently: true });
  if (!display || !sample) return noCleanup;
  canvas.className = "dream-poster-optics";
  canvas.setAttribute("aria-hidden", "true");
  controls.prepend(canvas);

  let inView = typeof IntersectionObserver === "undefined";
  let frame: number | undefined;
  let lightFrame: number | undefined;
  let position: [number, number] | undefined;
  let renderedSource = "";
  let shiftX = 0;
  let shiftY = 0;
  let imageFailed: HTMLImageElement | undefined;
  const clear = () => {
    delete controls.dataset.dreamOptics;
    delete canvas.dataset.dreamOpticsSource;
    renderedSource = "";
    if (shiftX || shiftY) {
      shiftX = shiftY = 0;
      controls.style.removeProperty("--dream-optics-shift-x");
      controls.style.removeProperty("--dream-optics-shift-y");
    }
  };

  const draw = () => {
    frame = undefined;
    if (!inView || document.hidden) return;
    const img = figure.querySelector<HTMLImageElement>(":scope > img");
    if (!img || !img.complete || !img.naturalWidth || img === imageFailed) {
      clear();
      return;
    }
    const bounds = controls.getBoundingClientRect();
    const art = img.getBoundingClientRect();
    if (!bounds.width || !bounds.height || !art.width || !art.height) {
      clear();
      return;
    }

    const { objectFit, objectPosition } = getComputedStyle(img);
    const fit = posterImageFit(
      art.width,
      art.height,
      img.naturalWidth,
      img.naturalHeight,
      objectFit,
      objectPosition,
    );
    // Portrait posters sit in a letterboxed image frame on desktop. Keep
    // the same touch targets, but let the liquid controls sit on the artwork,
    // rather than sampling invented colors from the empty margin.
    const home = {
      x: bounds.left - shiftX,
      y: bounds.top - shiftY,
      width: bounds.width,
      height: bounds.height,
    };
    const seat = seatPosterLens(home, {
      left: Math.max(art.left, art.left + fit.x),
      top: Math.max(art.top, art.top + fit.y),
      right: Math.min(art.right, art.left + fit.x + fit.w),
      bottom: Math.min(art.bottom, art.top + fit.y + fit.h),
    });
    if (!seat) {
      clear();
      return;
    }
    const dx = Math.round((seat.x - home.x) * 4) / 4;
    const dy = Math.round((seat.y - home.y) * 4) / 4;
    const scale = Math.min(1.4, Math.sqrt(MAX_LENS_PIXELS / (bounds.width * bounds.height)));
    const w = Math.max(1, Math.round(bounds.width * scale));
    const h = Math.max(1, Math.round(bounds.height * scale));
    const bx = (art.left + fit.x - home.x - dx) * scale + OVERSCAN;
    const by = (art.top + fit.y - home.y - dy) * scale + OVERSCAN;
    const source = [
      img.currentSrc,
      Math.round(bx),
      Math.round(by),
      Math.round(fit.w * scale),
      Math.round(fit.h * scale),
      w,
      h,
    ].join("|");
    if (source === renderedSource && dx === shiftX && dy === shiftY) return;

    try {
      texture.width = w + 2 * OVERSCAN;
      texture.height = h + 2 * OVERSCAN;
      sample.fillStyle = "#211425";
      sample.fillRect(0, 0, texture.width, texture.height);
      sample.drawImage(img, bx, by, fit.w * scale, fit.h * scale);
      const pixels = sample.getImageData(0, 0, texture.width, texture.height);
      const result = display.createImageData(w, h);
      refractPosterGlass(pixels.data, result.data, w, h);
      canvas.width = w;
      canvas.height = h;
      display.putImageData(result, 0, 0);
      shiftX = dx;
      shiftY = dy;
      controls.style.setProperty("--dream-optics-shift-x", `${dx}px`);
      controls.style.setProperty("--dream-optics-shift-y", `${dy}px`);
      canvas.dataset.dreamOpticsSource = img.currentSrc;
      controls.dataset.dreamOptics = "ready";
      renderedSource = source;
    } catch {
      imageFailed = img;
      clear();
    }
  };
  const schedule = () => {
    if (frame === undefined && inView && !document.hidden) frame = requestAnimationFrame(draw);
  };
  const imageLoad = (event: Event) => {
    if (event.target instanceof HTMLImageElement && event.target.parentElement === figure) {
      imageFailed = undefined;
      schedule();
    }
  };
  const changed = () => {
    clear();
    schedule();
  };
  const imgChanges = new MutationObserver(changed);
  imgChanges.observe(figure, { childList: true });

  const visibility =
    typeof IntersectionObserver === "undefined"
      ? undefined
      : new IntersectionObserver(([entry]) => {
          inView = entry.isIntersecting;
          if (inView) schedule();
        });
  visibility?.observe(controls);
  const sizes = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(schedule);
  sizes?.observe(controls);
  sizes?.observe(figure);

  const stopLight = () => {
    if (lightFrame !== undefined) cancelAnimationFrame(lightFrame);
    lightFrame = undefined;
    position = undefined;
    delete controls.dataset.opticsPointing;
  };
  const moveLight = (event: PointerEvent) => {
    if ((event.pointerType === "touch" && event.type !== "pointerdown") || motion.matches) return;
    position = [event.clientX, event.clientY];
    if (lightFrame !== undefined) return;
    lightFrame = requestAnimationFrame(() => {
      lightFrame = undefined;
      if (!position) return;
      const rect = controls.getBoundingClientRect();
      controls.style.setProperty(
        "--dream-optics-x",
        `${((position[0] - rect.left) / rect.width) * 100}%`,
      );
      controls.style.setProperty(
        "--dream-optics-y",
        `${((position[1] - rect.top) / rect.height) * 100}%`,
      );
      controls.dataset.opticsPointing = "";
    });
  };
  figure.addEventListener("load", imageLoad, true);
  figure.addEventListener("animationend", schedule);
  window.addEventListener("resize", schedule);
  document.addEventListener("visibilitychange", schedule);
  controls.addEventListener("pointermove", moveLight, { passive: true });
  controls.addEventListener("pointerdown", moveLight, { passive: true });
  controls.addEventListener("pointerleave", stopLight);
  controls.addEventListener("pointercancel", stopLight);
  motion.addEventListener("change", stopLight);
  schedule();

  return () => {
    if (frame !== undefined) cancelAnimationFrame(frame);
    stopLight();
    imgChanges.disconnect();
    sizes?.disconnect();
    visibility?.disconnect();
    figure.removeEventListener("load", imageLoad, true);
    figure.removeEventListener("animationend", schedule);
    window.removeEventListener("resize", schedule);
    document.removeEventListener("visibilitychange", schedule);
    controls.removeEventListener("pointermove", moveLight);
    controls.removeEventListener("pointerdown", moveLight);
    controls.removeEventListener("pointerleave", stopLight);
    controls.removeEventListener("pointercancel", stopLight);
    motion.removeEventListener("change", stopLight);
    controls.style.removeProperty("--dream-optics-x");
    controls.style.removeProperty("--dream-optics-y");
    canvas.remove();
    clear();
  };
}
