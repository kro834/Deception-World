import { createSweetWarLight } from "./sweet-war-light";

const duration = 3200;
const stillQuery = "(prefers-reduced-motion: reduce), (forced-colors: active)";
const motionAllowed = (still: MediaQueryList) =>
  !still.matches && document.documentElement.dataset.worldEffects !== "economy";

// The button follows live preferences even after the one-shot animator exits.
export function watchSweetWarMotion(update: (enabled: boolean) => void) {
  const still = matchMedia(stillQuery);
  const check = () => update(motionAllowed(still));
  const observer = new MutationObserver(check);
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ["data-world-effects"] });
  still.addEventListener("change", check);
  check();
  return () => {
    still.removeEventListener("change", check);
    observer.disconnect();
  };
}

const progress = (t: number, start: number, end: number) =>
  Math.min(1, Math.max(0, (t - start) / (end - start)));
const ease = (x: number) => 1 - (1 - x) ** 3;
const bell = (t: number, at: number, width: number) => Math.exp(-(((t - at) / width) ** 2));

// The native artwork has an empty seam at y=609 between the gold dial
// and the rose wordmark. Draw both parts from the same decoded candidate.
function titlePainter(canvas: HTMLCanvasElement, image: HTMLImageElement) {
  // The parent uses screen blending, so opaque black is the neutral backdrop.
  // A transparent canvas would expose the rectangular edge of the shine.
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) throw new Error("No title surface");
  const width = Math.min(1536, Math.ceil(image.clientWidth * devicePixelRatio));
  const overshoot = Math.min(.105, Math.max(0, window.innerWidth / image.clientWidth - 1) * .7);
  const height = Math.round(width * 2 / 3);
  canvas.width = Math.round(width * 1.5);
  canvas.height = Math.round(height * 1.5);
  const seam = 609 / 1024;
  const x = (canvas.width - width) / 2;
  const y = (canvas.height - height) / 2;

  // Downsample the actual print once to diffuse the brightest facets.
  // The tiny warm and rose reflections move with the corresponding letters.
  const halo = document.createElement("canvas");
  halo.width = 96;
  halo.height = 64;
  const bloom = halo.getContext("2d");
  if (bloom) {
    bloom.imageSmoothingQuality = "high";
    bloom.drawImage(image, 0, 0, halo.width, halo.height);
    bloom.globalCompositeOperation = "multiply";
    bloom.fillStyle = "#ffcf80";
    bloom.fillRect(0, 0, 96, 38);
    bloom.fillStyle = "#ff679e";
    bloom.fillRect(0, 38, 96, 26);
  }

  function band(top: number, bottom: number, scale: number, shift: number, alpha: number, angle = 0, glow = 0) {
    if (!ctx || alpha < .002) return;
    const pivot = top ? .75 : .5;
    ctx.save();
    ctx.translate(x + width * (.516 + shift), y + height * pivot);
    ctx.rotate(angle);
    ctx.scale(scale, scale);
    ctx.globalAlpha = alpha;
    // Clip in destination coordinates. The natural dimensions of a srcset
    // candidate are density-corrected and need not match its pixel grid.
    ctx.beginPath();
    ctx.rect(-.516 * width, (top - pivot) * height, width, (bottom - top) * height);
    ctx.clip();
    ctx.globalCompositeOperation = "lighter";
    ctx.drawImage(image, -.516 * width, -pivot * height, width, height);
    if (glow > .01 && bloom) {
      ctx.globalAlpha = Math.min(1, glow * alpha);
      ctx.drawImage(halo, -.516 * width, -pivot * height, width, height);
    }
    ctx.restore();
  }

  return (ms: number) => {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    const rush = progress(ms, 0, 750);
    const hit = progress(ms, 750, 1210);
    const strike = progress(ms, 900, 1300);
    const settle = progress(ms, 1300, 1680);
    // Wind up, recoil on impact, then settle precisely on the native print.
    const scale = .34 + (.66 + overshoot) * rush ** 2.65 - overshoot * ease(hit)
      - .038 * Math.sin(hit * Math.PI * 2) * (1 - hit);
    const tilt = -.24 * (1 - rush) ** 1.4 + .018 * Math.sin(hit * Math.PI * 2) * (1 - hit);
    const visibility = .18 + .82 * progress(ms, 270, 720);
    const slip = .87 * (1 - strike ** 2) - .036 * (strike - ease(settle));
    const roseTilt = .105 * (1 - strike);
    const roseScale = 1 + .18 * (1 - strike) + overshoot * (strike - ease(settle));
    if (ms < 1050) {
      // Warm echoes fall behind the advancing crest, then collapse into it.
      for (let i = 3; i > 0; i--)
        band(0, seam, scale - i * .058, 0, .12 * bell(ms, 690, 112), tilt - .025 * i);
    }
    if (ms >= 1680) {
      ctx.drawImage(image, x, y, width, height);
    } else {
      band(0, seam, scale, 0, visibility, tilt, 1.2 * bell(ms, 759, 145));
      for (let i = 3; i > 0; i--)
        band(seam, 1, roseScale, slip + i * .08, .14 * bell(ms, 1220, 105), roseTilt);
      band(seam, 1, roseScale, slip, progress(ms, 904, 1230), roseTilt, 1.3 * bell(ms, 1300, 170));
    }

    // Overlay preserves black and avoids clipping individual RGB channels.
    if (ms > 1620 && ms < 2450) {
      const p = progress(ms, 1620, 2450);
      const edge = x + width * (p * 1.8 - .46);
      const shine = ctx.createLinearGradient(edge, y, edge + width * .32, y + height * .13);
      shine.addColorStop(0, "#ffb63600");
      shine.addColorStop(.35, "#ffbd5c59");
      shine.addColorStop(.48, "#fffdddce");
      shine.addColorStop(.53, "#fffbd07a");
      shine.addColorStop(.68, "#ffc1df12");
      shine.addColorStop(1, "#ffdf7300");
      ctx.save();
      ctx.globalCompositeOperation = "overlay";
      ctx.fillStyle = shine;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      // A second narrow gleam follows the first along the polished edges.
      ctx.translate(-width * .11, 0);
      ctx.globalAlpha = .48;
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.restore();
    }
  };
}

export function playSweetWarEntrance(stage: HTMLElement) {
  const image = stage.querySelector("h1 img");
  const title = stage.querySelector("h1");
  const light = stage.querySelector<HTMLCanvasElement>(".sw-light");
  const ink = stage.querySelector<HTMLCanvasElement>(".sw-ink");
  if (!(image instanceof HTMLImageElement) || !title || !light || !ink) return;

  const still = matchMedia(stillQuery);
  const root = document.documentElement;
  let stopped = false;
  let frame = 0;
  let start: number | undefined;
  let ready = false;
  const events = new AbortController();
  const observer = new MutationObserver(check);
  const timeout = window.setTimeout(finish, 6500);

  function finish() {
    if (stopped) return;
    stopped = true;
    observer.disconnect();
    events.abort();
    window.clearTimeout(timeout);
    cancelAnimationFrame(frame);
    stage.dataset.swIntro = "done";
    // Release the two temporary backing stores, even on navigation or interruption.
    for (const surface of [ink, light]) if (surface) surface.width = surface.height = 0;
  }

  function check() {
    if (stopped) return;
    if (document.hidden || !motionAllowed(still)) return finish();
    const covered = root.hasAttribute("data-loading") ||
      ["covering", "revealing"].includes(root.dataset.routeCover ?? "");
    if (root.hasAttribute("data-side-menu-open") && !covered) return finish();
    if (covered) {
      if (frame) finish();
      return;
    }
    if (!ready || frame || !light || !title || !ink || !(image instanceof HTMLImageElement)) return;
    try {
      const paint = titlePainter(ink, image);
      const glow = createSweetWarLight(light, title);
      const draw = (now: number) => {
        if (stopped) return;
        start ??= now;
        const ms = now - start;
        if (ms >= duration || !stage.isConnected) return finish();
        try {
          if (ms < 2470) paint(ms);
          glow(ms);
          const phase = ms < 2470 ? "strike" : "afterglow";
          if (stage.dataset.swIntro !== phase) stage.dataset.swIntro = phase;
          frame = requestAnimationFrame(draw);
        } catch {
          finish();
        }
      };
      frame = requestAnimationFrame(draw);
    } catch {
      finish();
    }
  }

  const options = { signal: events.signal };
  stage.dataset.swIntro = "waiting";
  observer.observe(root, { attributes: true, attributeFilter: [
    "data-loading", "data-route-cover", "data-side-menu-open", "data-world-effects",
  ] });
  window.addEventListener("pagehide", finish, options);
  document.addEventListener("visibilitychange", check, options);
  still.addEventListener("change", check, options);
  image.addEventListener("error", finish, options);
  check();
  if (!stopped) {
    if (typeof image.decode !== "function") finish();
    else image.decode().then(() => { ready = true; check(); }, finish);
  }
  return finish;
}
