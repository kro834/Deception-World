/** REXONANCE SAGA S-QUASAR — the change into ウルトラ (owner, 2026-12-03:
 * 「ウルトラへは宇宙の星々が集合する様なかっこいい壮大なエフェクトで」).
 *
 * A deep field of stars in S-Quasar's colours (ice and water-blue, violet,
 * crimson and gold glints) fills the whole viewport, then rushes in along
 * spiralling streams — the ouroboros, every stream turning the same way — and
 * converges on the figure: on the quasar core first, then along the armour's
 * bright bands. One bloom rises at the core as they condense (a single
 * swell, never a strobe) while the art beneath becomes ウルトラ; the stars that
 * have landed glint on the armour and go. Back to マックス is a short, calm
 * dispersal. About 1.5 s; it never takes input or holds the scroll.
 *
 * One fixed 2D canvas over the page for the play's length, then released.
 * Every star's place is a closed form of the play's progress and its own
 * constants (typed arrays made once per play): a frame allocates nothing and
 * draws only pre-rendered sprites. It stops at once when the figure leaves
 * the screen or the page is hidden. The still tiers never call it (the
 * callers crossfade there).
 */

import { createTeloborosArmorMorph } from "./teloboros-armor-morph.ts";

export const ULTRA_GATHER_MS = 1500;
export const ULTRA_DISPERSE_MS = 480;
/** Where, in the gather, the art beneath becomes ウルトラ. */
export const ULTRA_SWAP_AT = 0.56;
/** The single bloom: up from ULTRA_BLOOM[0] to its peak, down by [2]. */
export const ULTRA_BLOOM = [0.48, 0.62, 0.94] as const;
export const ULTRA_STAR_COUNT = 640;
const DPR_CAP = 1.5;

/** Star tones: ice-white, water-blue, violet, crimson, gold (sRGB). */
export const ULTRA_STAR_TONES: readonly (readonly [number, number, number])[] = [
  [236, 248, 255],
  [110, 200, 255],
  [182, 134, 255],
  [255, 96, 140],
  [255, 214, 140],
];
/** Each tone's share of the field (crimson only as rare glints). */
const TONE_WEIGHTS = [0.3, 0.32, 0.2, 0.06, 0.12];

export type UltraStarsKind = "gather" | "disperse";
export type UltraStarsPlayback = { stop: () => void; retire: () => void };
export type ArtRect = { x: number; y: number; w: number; h: number };
export type UltraStarsOptions = {
  kind: UltraStarsKind;
  /** The element the figure is drawn in (its rect follows the scroll). */
  figure: HTMLElement;
  /** Writes the art's rect (viewport CSS px) into `out`; false when it has none. */
  rect: (out: ArtRect) => boolean;
  /** The ウルトラ art: the stars' landing places are sampled from it. */
  target: string;
  /** Its core (the quasar vortex on the chest), art-normalised. */
  core?: readonly [number, number];
  /** Called once when the art beneath should change. */
  swap: () => void;
  /** Called once at the end (or when stopped early). */
  done?: () => void;
  /** Keeps the field inside this element's box (the suit-up's visual
   * column: no star over the page's nav, its heading or its console). The
   * stars start within it and the canvas is clipped to it as it scrolls.
   * Without it the field is the viewport's (the page's hero). */
  within?: HTMLElement;
};

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const smooth = (a: number, b: number, x: number) => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** A seeded hash in [0, 1). */
const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

let sheet: HTMLCanvasElement | null = null;
let bloom: HTMLCanvasElement | null = null;
const SPRITE = 32;
/** The stars' sprites (one per tone: a soft core with a four-point glint)
 * and the bloom, drawn once per page. */
export function ultraStarSprites(doc: Document) {
  if (sheet && bloom) return { sheet, bloom };
  sheet = doc.createElement("canvas");
  sheet.width = SPRITE * ULTRA_STAR_TONES.length;
  sheet.height = SPRITE;
  const c = sheet.getContext("2d");
  if (c) {
    ULTRA_STAR_TONES.forEach(([r, g, b], i) => {
      const cx = i * SPRITE + SPRITE / 2;
      const cy = SPRITE / 2;
      const glow = c.createRadialGradient(cx, cy, 0, cx, cy, SPRITE / 2);
      glow.addColorStop(0, "rgba(255,255,255,1)");
      glow.addColorStop(0.16, `rgba(${r},${g},${b},0.95)`);
      glow.addColorStop(0.45, `rgba(${r},${g},${b},0.28)`);
      glow.addColorStop(1, `rgba(${r},${g},${b},0)`);
      c.fillStyle = glow;
      c.fillRect(i * SPRITE, 0, SPRITE, SPRITE);
      c.fillStyle = `rgba(${Math.min(255, r + 40)},${Math.min(255, g + 40)},${Math.min(255, b + 40)},0.7)`;
      c.fillRect(cx - 0.5, 2, 1, SPRITE - 4);
      c.fillRect(i * SPRITE + 2, cy - 0.5, SPRITE - 4, 1);
    });
  }
  bloom = doc.createElement("canvas");
  bloom.width = bloom.height = 256;
  const b = bloom.getContext("2d");
  if (b) {
    const glow = b.createRadialGradient(128, 128, 0, 128, 128, 128);
    glow.addColorStop(0, "rgba(240,250,255,0.95)");
    glow.addColorStop(0.18, "rgba(150,214,255,0.55)");
    glow.addColorStop(0.45, "rgba(150,110,255,0.2)");
    glow.addColorStop(1, "rgba(80,60,200,0)");
    b.fillStyle = glow;
    b.fillRect(0, 0, 256, 256);
  }
  return { sheet, bloom };
}

/** Landing places from the ウルトラ art: its bright, painted pixels (the core,
 * the bands), read once from a small copy; and its core (the brightest
 * pixels' centre). Art-normalised (0–1). */
export function sampleUltraTargets(
  rgba: Uint8ClampedArray,
  w: number,
  h: number,
  count: number,
  given?: readonly [number, number],
): { x: Float32Array; y: Float32Array; core: [number, number] } {
  const score = new Float32Array(w * h);
  let total = 0;
  let cx = 0;
  let cy = 0;
  let cw = 0;
  for (let i = 0; i < w * h; i += 1) {
    const a = rgba[i * 4 + 3] / 255;
    const l = (0.2126 * rgba[i * 4] + 0.7152 * rgba[i * 4 + 1] + 0.0722 * rgba[i * 4 + 2]) / 255;
    const s = a * l * l * l;
    score[i] = s;
    total += s;
    if (s > 0.35) {
      cx += (i % w) * s * s;
      cy += Math.floor(i / w) * s * s;
      cw += s * s;
    }
  }
  const x = new Float32Array(count);
  const y = new Float32Array(count);
  const core: [number, number] = given
    ? [given[0], given[1]]
    : cw > 0
      ? [(cx / cw + 0.5) / w, (cy / cw + 0.5) / h]
      : [0.5, 0.3];
  // A third land on the core; the rest by brightness over the art.
  const cdf = new Float32Array(w * h);
  let run = 0;
  for (let i = 0; i < w * h; i += 1) cdf[i] = run += score[i];
  for (let k = 0; k < count; k += 1) {
    if (k % 3 === 0 || total <= 0) {
      const a = hash(k * 3.1) * Math.PI * 2;
      const r = hash(k * 5.7) * 0.05;
      x[k] = core[0] + Math.cos(a) * r;
      y[k] = core[1] + Math.sin(a) * r * 0.7;
      continue;
    }
    const want = hash(k * 7.3 + 1) * run;
    let lo = 0;
    let hi = w * h - 1;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (cdf[mid] < want) lo = mid + 1;
      else hi = mid;
    }
    x[k] = (lo % w + hash(k * 9.1)) / w;
    y[k] = (Math.floor(lo / w) + hash(k * 2.3)) / h;
  }
  return { x, y, core };
}

/** The drawn rect of the art in `element`'s box (object-fit contain or
 * cover, object-position at `positionY`), in viewport CSS px, into `out`. */
export function fitRect(
  element: Element,
  natural: { readonly width: number; readonly height: number },
  fit: "contain" | "cover",
  positionY: number,
  out: ArtRect,
): boolean {
  const box = element.getBoundingClientRect();
  if (!box.width || !box.height) return false;
  const k = (fit === "cover" ? Math.max : Math.min)(box.width / natural.width, box.height / natural.height);
  out.w = natural.width * k;
  out.h = natural.height * k;
  out.x = box.left + (box.width - out.w) / 2;
  out.y = box.top + (box.height - out.h) * positionY;
  return true;
}

/** Stop immediately for still tiers or teardown; retire a visible field gently on reversal. */
export function playUltraStars(options: UltraStarsOptions): UltraStarsPlayback {
  const doc = options.figure.ownerDocument;
  const view = doc.defaultView ?? window;
  let stopped = false;
  let swapped = false;
  let painted = false;
  let release: Animation | null = null;
  let late = 0;
  let raf = 0;
  let canvas: HTMLCanvasElement | null = null;
  let observer: IntersectionObserver | null = null;
  const swap = () => {
    if (swapped) return;
    swapped = true;
    options.swap();
  };
  const finish = () => {
    if (stopped) return;
    stopped = true;
    if (raf) view.cancelAnimationFrame(raf);
    view.clearTimeout(late);
    release?.cancel();
    observer?.disconnect();
    doc.removeEventListener("visibilitychange", hidden);
    swap();
    if (canvas) {
      canvas.width = canvas.height = 0;
      canvas.remove();
    }
    options.done?.();
  };
  const hidden = () => {
    if (doc.hidden) finish();
  };
  doc.addEventListener("visibilitychange", hidden);
  observer = new IntersectionObserver(([entry]) => {
    if (!entry.isIntersecting) finish();
  });
  observer.observe(options.figure);
  const gather = options.kind === "gather";
  const duration = gather ? ULTRA_GATHER_MS : ULTRA_DISPERSE_MS;
  const count = gather ? ULTRA_STAR_COUNT : Math.round(ULTRA_STAR_COUNT * 0.35);
  if (!gather) swap();

  // An art that is not in within 900 ms (a cold cache): the change is made
  // at once rather than late.
  late = view.setTimeout(finish, 900);
  const art = new Image();
  art.decoding = "async";
  art.src = options.target;
  void art
    .decode()
    .catch(() => undefined)
    .then(() => {
      view.clearTimeout(late);
      if (stopped) return;
      const rect0: ArtRect = { x: 0, y: 0, w: 0, h: 0 };
      const rect: ArtRect = { x: 0, y: 0, w: 0, h: 0 };
      if (!options.rect(rect0) || !art.naturalWidth) {
        finish();
        return;
      }
      // The landing places, read once from a small copy of the art.
      const probe = doc.createElement("canvas");
      probe.width = 64;
      probe.height = Math.max(1, Math.round((64 * art.naturalHeight) / art.naturalWidth));
      const pc = probe.getContext("2d", { willReadFrequently: true });
      if (!pc) {
        finish();
        return;
      }
      pc.drawImage(art, 0, 0, probe.width, probe.height);
      const pixels = pc.getImageData(0, 0, probe.width, probe.height).data;
      probe.width = probe.height = 0;
      const target = sampleUltraTargets(
        pixels,
        64,
        Math.round((64 * art.naturalHeight) / art.naturalWidth),
        count,
        options.core,
      );
      const { sheet: stars, bloom: glow } = ultraStarSprites(doc);
      // Each star's constants: its start (polar, about the core, in units of
      // the viewport's diagonal), its delay, its run, its sweep, tone, size.
      const r0 = new Float32Array(count);
      const a0 = new Float32Array(count);
      const sweep = new Float32Array(count);
      const delay = new Float32Array(count);
      const run = new Float32Array(count);
      const tone = new Uint8Array(count);
      const size = new Float32Array(count);
      const twinkle = new Float32Array(count);
      const vw0 = view.innerWidth;
      const vh0 = view.innerHeight;
      const diag = Math.hypot(vw0, vh0);
      const coreX0 = rect0.x + target.core[0] * rect0.w;
      const coreY0 = rect0.y + target.core[1] * rect0.h;
      const bounds = options.within?.getBoundingClientRect() ?? null;
      for (let i = 0; i < count; i += 1) {
        // Anywhere on the viewport (a little past its edges), or anywhere in
        // the box the field is kept to.
        const sx = bounds ? bounds.left + hash(i * 1.37 + 4) * bounds.width : (hash(i * 1.37 + 4) * 1.2 - 0.1) * vw0;
        const sy = bounds ? bounds.top + hash(i * 2.11 + 9) * bounds.height : (hash(i * 2.11 + 9) * 1.2 - 0.1) * vh0;
        const dx = sx - coreX0;
        const dy = sy - coreY0;
        r0[i] = Math.hypot(dx, dy) / diag;
        a0[i] = Math.atan2(dy, dx);
        // The ouroboros: every stream turns the same way, 0.6–1.4 turns
        // beyond the angle to its landing place.
        const tx = rect0.x + target.x[i] * rect0.w - coreX0;
        const ty = rect0.y + target.y[i] * rect0.h - coreY0;
        const at = Math.atan2(ty, tx);
        let d = (((at - a0[i]) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
        d += Math.PI * 2 * (hash(i * 4.9) < 0.5 ? 0.6 : 1) - (d > Math.PI * 1.4 ? Math.PI * 2 : 0);
        sweep[i] = d;
        // Outer stars leave first, so the field closes in as one spiral.
        delay[i] = gather ? 0.04 + (1 - Math.min(1, r0[i] * 1.6)) * 0.14 + hash(i * 6.2) * 0.1 : hash(i * 6.2) * 0.25;
        run[i] = gather ? 0.38 + hash(i * 8.8) * 0.14 : 0.45 + hash(i * 8.8) * 0.3;
        let pick = hash(i * 3.3 + 2);
        let t = 0;
        while (t < TONE_WEIGHTS.length - 1 && pick > TONE_WEIGHTS[t]) pick -= TONE_WEIGHTS[t++];
        tone[i] = t;
        size[i] = 0.55 + hash(i * 5.5) ** 2 * 1.3;
        twinkle[i] = hash(i * 7.7) * Math.PI * 2;
      }
      canvas = doc.createElement("canvas");
      canvas.className = "tb-ultra-stars";
      canvas.setAttribute("aria-hidden", "true");
      Object.assign(canvas.style, {
        position: "fixed",
        inset: "0",
        width: "100%",
        height: "100%",
        pointerEvents: "none",
        zIndex: "6",
      });
      doc.body.append(canvas);
      const context = canvas.getContext("2d");
      if (!context) {
        finish();
        return;
      }
      let width = 0;
      let height = 0;
      let ratio = 1;
      let started = 0;
      let clipped = "";
      const frame = (now: number) => {
        raf = 0;
        if (stopped || !canvas) return;
        if (!started) started = now;
        const u = clamp01((now - started) / duration);
        const vw = view.innerWidth;
        const vh = view.innerHeight;
        const r = Math.min(view.devicePixelRatio || 1, DPR_CAP);
        if (vw !== width || vh !== height || r !== ratio) {
          width = vw;
          height = vh;
          ratio = r;
          canvas.width = Math.round(vw * r);
          canvas.height = Math.round(vh * r);
        }
        context.setTransform(1, 0, 0, 1, 0, 0);
        context.clearRect(0, 0, canvas.width, canvas.height);
        if (!options.rect(rect)) {
          finish();
          return;
        }
        if (options.within) {
          // The spirals' sweep stays inside the box too (it follows the scroll).
          const box = options.within.getBoundingClientRect();
          const clip = `inset(${Math.max(0, box.top).toFixed(1)}px ${Math.max(0, vw - box.right).toFixed(1)}px ${Math.max(0, vh - box.bottom).toFixed(1)}px ${Math.max(0, box.left).toFixed(1)}px)`;
          if (clip !== clipped) {
            clipped = clip;
            canvas.style.clipPath = clip;
          }
        }
        context.setTransform(ratio, 0, 0, ratio, 0, 0);
        context.globalCompositeOperation = "lighter";
        const coreX = rect.x + target.core[0] * rect.w;
        const coreY = rect.y + target.core[1] * rect.h;
        const field = gather ? smooth(0, 0.1, u) * (1 - smooth(0.9, 1, u)) : 1 - smooth(0.55, 1, u);
        const scale = Math.max(5, Math.min(14, rect.w * 0.028));
        for (let i = 0; i < count; i += 1) {
          const e = clamp01((u - delay[i]) / run[i]);
          const tx = rect.x + target.x[i] * rect.w;
          const ty = rect.y + target.y[i] * rect.h;
          const sz = scale * size[i];
          const sprite = tone[i] * SPRITE;
          if (gather) {
            if (e >= 1) {
              // Landed: a glint on the armour, then gone.
              const after = clamp01((u - delay[i] - run[i]) / 0.2);
              const a = (1 - after) * field * (0.7 + 0.3 * Math.sin(twinkle[i] + u * 12));
              if (a <= 0.01) continue;
              context.globalAlpha = a;
              const g = sz * (1.4 - after * 0.8);
              context.drawImage(stars, sprite, 0, SPRITE, SPRITE, tx - g / 2, ty - g / 2, g, g);
              continue;
            }
            // In flight: on the spiral about the core, closing on its place.
            // Three samples along the path make its streak.
            for (let k = 2; k >= 0; k -= 1) {
              const ek = Math.max(0, e - k * 0.05);
              const q = ek * ek * (3 - 2 * ek);
              const rr = r0[i] * diag * (1 - q);
              const th = a0[i] + sweep[i] * q;
              const x = coreX + Math.cos(th) * rr + (tx - coreX) * q;
              const y = coreY + Math.sin(th) * rr + (ty - coreY) * q;
              const a =
                field *
                (k === 0 ? 0.55 + 0.45 * Math.sin(twinkle[i] + u * 14) ** 2 : k === 1 ? 0.42 : 0.18) *
                (e > 0 ? 1 : 0.55);
              if (a <= 0.01 || x < -20 || y < -20 || x > vw + 20 || y > vh + 20) continue;
              const g = sz * (k === 0 ? 1 : 0.8 - k * 0.15) * (1 + (1 - q) * 0.6);
              context.globalAlpha = a;
              context.drawImage(stars, sprite, 0, SPRITE, SPRITE, x - g / 2, y - g / 2, g, g);
            }
          } else {
            // The dispersal: from the armour outward, turning back the
            // other way, fading.
            const q = e * (2 - e);
            const out = q * (0.18 + r0[i] * 0.3) * diag;
            const th = a0[i] - q * 0.8;
            const x = tx + Math.cos(th) * out;
            const y = ty + Math.sin(th) * out;
            const a = field * (1 - e) * (e > 0 ? 1 : 0.6);
            if (a <= 0.01) continue;
            context.globalAlpha = a;
            context.drawImage(stars, sprite, 0, SPRITE, SPRITE, x - sz / 2, y - sz / 2, sz, sz);
          }
        }
        if (gather) {
          // The single bloom at the core as the stars condense.
          const b =
            smooth(ULTRA_BLOOM[0], ULTRA_BLOOM[1], u) * (1 - smooth(ULTRA_BLOOM[1], ULTRA_BLOOM[2], u)) * 0.8;
          if (b > 0.01) {
            const g = rect.w * (0.7 + 0.5 * smooth(ULTRA_BLOOM[0], ULTRA_BLOOM[2], u));
            context.globalAlpha = b;
            context.drawImage(glow, coreX - g / 2, coreY - g / 2, g, g);
          }
          if (u >= ULTRA_SWAP_AT) swap();
        }
        context.globalAlpha = 1;
        context.globalCompositeOperation = "source-over";
        painted = true;
        if (u >= 1) {
          finish();
          return;
        }
        raf = view.requestAnimationFrame(frame);
      };
      raf = view.requestAnimationFrame(frame);
    });
  return {
    stop: finish,
    retire() {
      if (stopped || release) return;
      // Never light a field after the reader has reversed. For one already
      // on screen let its moving stars go, from their actual composited
      // opacity (lower over the portrait), without restarting the burst.
      if (!canvas || !painted || !canvas.animate) { finish(); return; }
      release = canvas.animate([{ opacity: view.getComputedStyle(canvas).opacity }, { opacity: 0 }],
        { duration: 160, easing: "ease-out", fill: "forwards" });
      release.onfinish = finish;
    },
  };
}

/** The same change inside the suit-up's own scene, as the scroll crosses its
 * form window into ウルトラ (the engine's chain, `u` 0–1 over the window): the
 * stars come in from beyond the figure along the same spirals, the bloom
 * swells at the core, マックス gives way to ウルトラ beneath. Drawn in figure px
 * on the scene's canvas, closed-form in `u` (scrubbing back undoes it); the
 * landing places are read once, on the first frame of the change. */
export function createUltraFormStars(
  doc: Document,
  size: { readonly width: number; readonly height: number },
  core: readonly [number, number],
) {
  const armor = createTeloborosArmorMorph(doc);
  const W = size.width;
  const H = size.height;
  const count = Math.round(ULTRA_STAR_COUNT * 0.6);
  let ready = false;
  let stars: HTMLCanvasElement | null = null;
  let glow: HTMLCanvasElement | null = null;
  const r0 = new Float32Array(count);
  const a0 = new Float32Array(count);
  const sweep = new Float32Array(count);
  const delay = new Float32Array(count);
  const run = new Float32Array(count);
  const tone = new Uint8Array(count);
  const size0 = new Float32Array(count);
  const tx = new Float32Array(count);
  const ty = new Float32Array(count);
  const prepare = (to: CanvasImageSource) => {
    ready = true;
    const made = ultraStarSprites(doc);
    stars = made.sheet;
    glow = made.bloom;
    const probe = doc.createElement("canvas");
    probe.width = 64;
    probe.height = 96;
    const pc = probe.getContext("2d", { willReadFrequently: true });
    let target: { x: Float32Array; y: Float32Array } | null = null;
    if (pc) {
      try {
        pc.drawImage(to, 0, 0, 64, 96);
        target = sampleUltraTargets(pc.getImageData(0, 0, 64, 96).data, 64, 96, count, [core[0] / W, core[1] / H]);
      } catch {
        target = null;
      }
    }
    probe.width = probe.height = 0;
    const reach = Math.hypot(W, H) * 0.75;
    for (let i = 0; i < count; i += 1) {
      tx[i] = (target ? target.x[i] : 0.5 + (hash(i * 3.7) - 0.5) * 0.3) * W;
      ty[i] = (target ? target.y[i] : 0.3 + (hash(i * 4.1) - 0.5) * 0.5) * H;
      const a = hash(i * 1.37 + 4) * Math.PI * 2;
      r0[i] = reach * (0.55 + hash(i * 2.11 + 9) * 0.45);
      a0[i] = a;
      const at = Math.atan2(ty[i] - core[1], tx[i] - core[0]);
      let d = (((at - a) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
      d += Math.PI * 2 * (hash(i * 4.9) < 0.5 ? 0.6 : 1) - (d > Math.PI * 1.4 ? Math.PI * 2 : 0);
      sweep[i] = d;
      delay[i] = 0.02 + hash(i * 6.2) * 0.22;
      run[i] = 0.36 + hash(i * 8.8) * 0.16;
      let pick = hash(i * 3.3 + 2);
      let t = 0;
      while (t < TONE_WEIGHTS.length - 1 && pick > TONE_WEIGHTS[t]) pick -= TONE_WEIGHTS[t++];
      tone[i] = t;
      size0[i] = 0.55 + hash(i * 5.5) ** 2 * 1.3;
    }
  };
  const draw = (
    context: CanvasRenderingContext2D,
    from: CanvasImageSource,
    to: CanvasImageSource,
    _fromKey: string,
    toKey: string,
    u: number,
  ): boolean => {
    if (toKey !== "ultra") return false;
    if (!armor) return false;
    if (!ready) prepare(to);
    if (!stars || !glow) return false;
    // The parent scene has already drawn the completed Max. Remove its old
    // silhouette before the plates move, including where Ultra is transparent.
    context.globalCompositeOperation = "source-over";
    context.globalAlpha = 1;
    context.clearRect(0, 0, W, H);
    armor.draw(context, from, to, W, H, smooth(0.08, 0.94, u));
    context.globalCompositeOperation = "lighter";
    const field = smooth(0, 0.08, u) * (1 - smooth(0.9, 1, u));
    const scale = W * 0.026;
    for (let i = 0; i < count; i += 1) {
      const e = clamp01((u - delay[i]) / run[i]);
      const sz = scale * size0[i];
      const sprite = tone[i] * SPRITE;
      if (e >= 1) {
        const after = clamp01((u - delay[i] - run[i]) / 0.2);
        const a = (1 - after) * field;
        if (a <= 0.01) continue;
        context.globalAlpha = a;
        const g = sz * (1.4 - after * 0.8);
        context.drawImage(stars, sprite, 0, SPRITE, SPRITE, tx[i] - g / 2, ty[i] - g / 2, g, g);
        continue;
      }
      for (let k = 2; k >= 0; k -= 1) {
        const ek = Math.max(0, e - k * 0.05);
        const q = ek * ek * (3 - 2 * ek);
        const rr = r0[i] * (1 - q);
        const th = a0[i] + sweep[i] * q;
        const x = core[0] + Math.cos(th) * rr + (tx[i] - core[0]) * q;
        const y = core[1] + Math.sin(th) * rr + (ty[i] - core[1]) * q;
        const a = field * (k === 0 ? 0.9 : k === 1 ? 0.42 : 0.18) * (e > 0 ? 1 : 0.5);
        if (a <= 0.01) continue;
        const g = sz * (k === 0 ? 1 : 0.8 - k * 0.15) * (1 + (1 - q) * 0.6);
        context.globalAlpha = a;
        context.drawImage(stars, sprite, 0, SPRITE, SPRITE, x - g / 2, y - g / 2, g, g);
      }
    }
    // Keep the armor outline legible during the upgrade. The glow follows
    // the chest reactor without whitening the shoulder and waist plates.
    const b = smooth(ULTRA_BLOOM[0], ULTRA_BLOOM[1], u) * (1 - smooth(ULTRA_BLOOM[1], ULTRA_BLOOM[2], u)) * 0.34;
    if (b > 0.01) {
      const g = W * (0.28 + 0.18 * smooth(ULTRA_BLOOM[0], ULTRA_BLOOM[2], u));
      context.globalAlpha = b;
      context.drawImage(glow, core[0] - g / 2, core[1] - g / 2, g, g);
    }
    context.globalAlpha = 1;
    context.globalCompositeOperation = "source-over";
    return true;
  };
  return {
    draw,
    dispose() {
      armor?.dispose();
      // The sprite atlas and bloom are also used by the page-level stars.
      stars = glow = null;
    },
  };
}
