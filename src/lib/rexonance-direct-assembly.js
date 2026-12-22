// The wearer keeps the original suit's frame. HIGH and its two finishes
// share a wider painting centred on it. Excelsior keeps its own margins.
// ULTRA (owner, 2026-12-09) is the standard suit-up with more nanites from
// partway, completed by a burn into ULTRA (rexonance-ultra-burn.js). MAX
// (owner, 2026-11-12 and 2026-12-09) is the standard suit-up, burnt by green
// fire and blown apart into MAX (rexonance-max-blast.js).
import { createRexonanceMaxBlast } from "./rexonance-max-blast.js";
import { PRISM_CLASP, prismBurn } from "./rexonance-prism-driver.js";
import { createRexonanceUltraBurn } from "./rexonance-ultra-burn.js";
import { ULTRA_INRUSH, createRexonanceUltraInrush, ultraInrushGain } from "./rexonance-ultra-inrush.js";

const smooth = (t) => {
  const u = Math.min(1, Math.max(0, t));
  return u * u * (3 - 2 * u);
};
const rand = (i) => {
  const n = Math.sin(i * 78.233 + 43.1) * 43758.5453;
  return n - Math.floor(n);
};

/** Only the selected painting and its authored intermediate belong to this movie. */
export async function loadDirectFormSheets(sources, key, intermediate, picture) {
  const keys = intermediate ? [key, intermediate] : [key];
  const entries = await Promise.all(keys.map(async (id) => [id, await picture(sources[id], "high")]));
  return Object.fromEntries(entries);
}

/** ULTRA's selected entry on its progress (the art-exact frame from .86):
 * the standard suit forms from the reactor over `build` (the scroll's own
 * landing, compressed); from partway the nanites grow in number (`surge`:
 * the extra flights land over it, so they first show about .23 earlier, and
 * the inrush swarm, ULTRA_INRUSH.entry, pours in round them); then the
 * finished standard suit burns into ULTRA over `burn`. */
export const ULTRA_ENTRY = Object.freeze({
  build: Object.freeze([0.05, 0.42]),
  surge: Object.freeze([0.28, 0.5]),
  burn: Object.freeze([0.46, 0.845]),
});
/** The entry's inrush: points in the air at full gain (fine, coarse). */
export const ULTRA_ENTRY_INRUSH = Object.freeze({ fine: 700, coarse: 320 });
/** The extra nanites' share of the standard flights (fine, coarse pointer). */
export const ULTRA_ENTRY_MORE = Object.freeze({ fine: 0.95, coarse: 0.75 });
/** MAX's selected entry on its progress (the art-exact frame from .86): the
 * standard suit forms from the reactor over `build`, as ULTRA's does; then
 * green fire burns the finished suit and it explodes apart into MAX over
 * `blast` (MAX_BLAST's beats). */
export const MAX_ENTRY = Object.freeze({
  build: Object.freeze([0.05, 0.42]),
  blast: Object.freeze([0.44, 0.85]),
});
const stagedBuild = (range, beat) =>
  range[0] + (range[1] - range[0]) * Math.min(1, Math.max(0, (beat - 0.1) / 0.675));
const ultraBuild = (beat) => stagedBuild(ULTRA_ENTRY.build, beat);

export function rexonanceLanding(form, x, y, coreX, coreY) {
  const r = Math.hypot((x - coreX) * 0.74, y - coreY);
  if (form === "excelsior") return 0.11 + 0.65 * y + 0.035 * Math.sin(x * 21 + y * 13);
  if (form === "max") return 0.25 + Math.min(0.46, r * 0.82) + 0.045 * Math.sin(x * 27 - y * 17);
  return 0.12 + Math.min(0.6, r * 1.08) + 0.022 * Math.cos(x * 32 + y * 19);
}

export function createRexonanceDirectAssembly(doc, size, core, pad, coarse) {
  const { width: w, height: h } = size;
  const wide = w + pad * 2;
  const prism = prismBurn(size);
  const prismCore = [prism.left + prism.core[0], prism.core[1]];
  // The clasp is part of HIGH itself. Keep it mounted while the rest of
  // that same painting forms, without a second, differently placed buckle.
  const clasp = PRISM_CLASP.map(([x, y]) => [prism.left + x * prism.size.width / 1024, y * h / 1475]);
  function drawClasp(ctx, art) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(clasp[0][0], clasp[0][1]);
    for (let i = 1; i < clasp.length; i++) ctx.lineTo(clasp[i][0], clasp[i][1]);
    ctx.closePath();
    ctx.clip();
    ctx.drawImage(art, prism.left, 0, prism.size.width, h);
    ctx.restore();
  }
  // The entry canvas's reach about the figure (figure px): whence the inrush.
  const INRUSH_BOUNDS = new Float32Array([-pad, -h * 0.05, w + pad, h * 1.02]);
  // …and MAX's blast's (its top: the caller's room above the figure).
  const BLAST_BOUNDS = new Float32Array([-pad - prism.left, 0, w + pad - prism.left, h]);
  const cols = coarse ? 72 : 108,
    rows = Math.ceil((cols * h) / wide);
  const make = (width, height) => Object.assign(doc.createElement("canvas"), { width, height });
  const mask = make(cols, rows),
    plate = make(wide, h),
    body = make(wide, h);
  const brush = mask.getContext("2d", { willReadFrequently: true });
  const coating = plate.getContext("2d"),
    wearer = body.getContext("2d");
  // A soft outer flame and an incandescent ember share one cached sprite.
  const ember = make(48, 48);
  const heat = ember.getContext("2d");
  if (heat) {
    const glow = heat.createRadialGradient(24, 24, 0, 24, 24, 24);
    glow.addColorStop(0, "#efffc7");
    glow.addColorStop(0.2, "#adff7a");
    glow.addColorStop(0.5, "rgba(44,255,84,0.6)");
    glow.addColorStop(1, "rgba(12,210,60,0)");
    heat.fillStyle = glow;
    heat.fillRect(0, 0, 48, 48);
  }
  const pixels = brush?.createImageData(cols, rows);
  const beats = new Float32Array(cols * rows);
  let source,
    key,
    particles = [],
    burn = null,
    inrush = null,
    blast = null;
  // `staged`: ULTRA or MAX built as the standard suit (target is the
  // standard's art).
  function register(form, target, staged = false) {
    source = target;
    key = staged ? `${form}-standard` : form;
    particles = [];
    const x0 = form === "excelsior" ? 0 : pad + prism.left;
    const origin = form === "excelsior" ? core : prismCore;
    brush.clearRect(0, 0, cols, rows);
    brush.drawImage(target, (x0 * cols) / wide, 0, cols * (1 - (2 * x0) / wide), rows);
    let alpha;
    try {
      alpha = brush.getImageData(0, 0, cols, rows).data;
    } catch {
      /* Readback is optional. */
    }
    const sites = [];
    for (let i = 0; i < beats.length; i++) {
      const x = (((i % cols) + 0.5) * wide) / cols - pad;
      const y = ((Math.floor(i / cols) + 0.5) * h) / rows;
      beats[i] = Math.min(0.775, rexonanceLanding(staged ? "standard" : form, x / w, y / h, origin[0] / w, origin[1] / h));
      if (staged) beats[i] = form === "max" ? stagedBuild(MAX_ENTRY.build, beats[i]) : ultraBuild(beats[i]);
      if (alpha && alpha[i * 4 + 3] > 160) sites.push(i);
    }
    const base = coarse ? 84 : 164;
    for (let j = 0; sites.length && j < base; j++) {
      const i = sites[Math.floor(rand(j) * sites.length)];
      particles.push({
        x: (((i % cols) + 0.5) * wide) / cols - pad,
        y: ((Math.floor(i / cols) + 0.5) * h) / rows,
        t: beats[i],
        a: rand(j + 180) * Math.PI * 2,
        // (ULTRA's at the nanites' own fine grain: owner, 2026-11-21.)
        s: staged ? 1.6 + rand(j + 370) * 2.4 : 2 + rand(j + 370) * 6,
        more: false,
      });
    }
    if (!staged || form !== "ultra") return;
    // The inrush lands where the armour does (made once per registration).
    if (sites.length && !inrush) {
      const landings = new Float32Array(Math.min(600, sites.length) * 2);
      for (let k = 0; k < landings.length; k += 2) {
        const i = sites[Math.floor(rand(k + 2011) * sites.length)];
        landings[k] = (((i % cols) + 0.5) * wide) / cols - pad;
        landings[k + 1] = ((Math.floor(i / cols) + 0.5) * h) / rows;
      }
      inrush = createRexonanceUltraInrush(
        doc,
        landings,
        prismCore,
        coarse ? ULTRA_ENTRY_INRUSH.coarse : ULTRA_ENTRY_INRUSH.fine,
      );
    }
    // ULTRA's increase: more flights, landing over the surge, in its violet
    // and cyan (allocated here, once, like the rest).
    const [from, to] = ULTRA_ENTRY.surge;
    const more = Math.round(base * (coarse ? ULTRA_ENTRY_MORE.coarse : ULTRA_ENTRY_MORE.fine));
    for (let j = 0; sites.length && j < more; j++) {
      const i = sites[Math.floor(rand(j + 911) * sites.length)];
      particles.push({
        x: (((i % cols) + 0.5) * wide) / cols - pad,
        y: ((Math.floor(i / cols) + 0.5) * h) / rows,
        t: from + (to - from) * rand(j + 1290),
        a: rand(j + 1530) * Math.PI * 2,
        s: 1.6 + rand(j + 1770) * 2.4,
        more: true,
      });
    }
  }
  return {
    draw(ctx, p, form, under, driver, target, standard = null, room = 0) {
      const left = form === "excelsior" ? -pad : prism.left;
      const width = w - left * 2;
      if (target && p >= 0.86) {
        ctx.drawImage(target, left, 0, width, h);
        return;
      }
      if (!target || !brush || !coating || !wearer || !pixels) {
        ctx.drawImage(under, 0, 0, w, h);
        if (standard && form !== "excelsior") drawClasp(ctx, standard);
        else if (driver) ctx.drawImage(driver, 0, 0, w, h);
        return;
      }
      // ULTRA or MAX with the standard suit's art in hand: the standard
      // suit-up, then the burn (ULTRA) or the green fire and the blast (MAX).
      // (Without it: the radial reveal of the form's art.)
      const staged = (form === "ultra" || form === "max") && Boolean(standard);
      const built = staged ? standard : target;
      // (The standard's own flights, at the nanites' fine grain.)
      const look = staged ? "standard" : form;
      if (built !== source || key !== (staged ? `${form}-standard` : form)) {
        register(form, built, staged);
        // (The burn reads the two suits on this registration frame, not on
        // its own first one.)
        if (staged && target && form === "ultra") {
          burn ??= createRexonanceUltraBurn(doc, prism.size, prism.core, coarse);
          burn.prepare(standard, target);
        } else if (staged && target) {
          blast ??= createRexonanceMaxBlast(doc, prism.size, prism.core, coarse);
          blast.prepare(standard, target);
        }
      }
      for (let i = 0; i < beats.length; i++)
        pixels.data[i * 4 + 3] = 255 * smooth((p - beats[i]) / 0.082);
      brush.putImageData(pixels, 0, 0);
      wearer.clearRect(0, 0, wide, h);
      wearer.drawImage(under, pad, 0, w, h);
      if (driver && !staged) wearer.drawImage(driver, pad, 0, w, h);
      wearer.globalCompositeOperation = "destination-out";
      wearer.drawImage(mask, 0, 0, wide, h);
      wearer.globalCompositeOperation = "source-over";
      coating.clearRect(0, 0, wide, h);
      coating.drawImage(built, left + pad, 0, width, h);
      coating.globalCompositeOperation = "destination-in";
      coating.drawImage(mask, 0, 0, wide, h);
      coating.globalCompositeOperation = "source-over";
      ctx.drawImage(body, -pad, 0);
      ctx.drawImage(plate, -pad, 0);
      if (staged && p < (form === "max" ? MAX_ENTRY : ULTRA_ENTRY).build[1]) drawClasp(ctx, standard);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      const settle = 1 - smooth((p - 0.79) / 0.07);
      for (const { x, y, t, a, s, more } of particles) {
        const dt = p - t;
        const incoming = look !== "max";
        const u = incoming ? (dt + 0.23) / 0.27 : (dt + 0.06) / 0.2;
        if (look === "max") {
          const burning = (dt + 0.18) / 0.22;
          if (burning > 0 && burning < 1) {
            const flame = Math.sin(burning * Math.PI);
            const rise = s * (2.1 + flame * 2.5);
            ctx.globalAlpha = flame * 0.76 * settle;
            ctx.drawImage(
              ember,
              x - s * 2.3 + s * Math.sin(p * 50 + a),
              y - rise,
              s * 4.6,
              rise * 1.6,
            );
          }
        }
        if (u <= 0 || u >= 1) continue;
        const travel = incoming ? 1 - smooth(u) : smooth(u);
        const dx = Math.cos(a) * w * travel * (incoming ? 0.73 : 0.32);
        const dy =
          form === "excelsior"
            ? -h * travel * 0.28
            : look === "max"
              ? (y - core[1]) * travel * 0.38 - s * travel * 5
              : Math.sin(a) * h * travel * 0.38;
        ctx.globalAlpha = Math.sin(u * Math.PI) * 0.88 * settle;
        ctx.fillStyle =
          look === "max"
            ? s < 5
              ? "#60ff80"
              : "#d4ff97"
            : more
              ? s < 2.8
                ? "#c9a2ff"
                : "#9ef0ff"
              : s < 5
                ? "#8effcc"
                : "#f1fff6";
        ctx.beginPath();
        const px = x + dx,
          py = y + dy;
        ctx.moveTo(px, py - s * (look === "max" ? 2.7 : 1.9));
        ctx.lineTo(px + s * 0.8, py);
        ctx.lineTo(px, py + s);
        ctx.lineTo(px - s * 0.8, py);
        ctx.closePath();
        ctx.fill();
      }
      ctx.restore();
      if (!staged) return;
      if (form === "max") {
        // The finished standard suit burns in green fire and blows apart.
        const [from, to] = MAX_ENTRY.blast;
        const u = (p - from) / (to - from);
        if (u <= 0) return;
        ctx.save();
        ctx.translate(prism.left, 0);
        BLAST_BOUNDS[1] = -room;
        blast.draw(ctx, Math.min(1, u), standard, target, p * 3.1, BLAST_BOUNDS);
        ctx.restore();
        return;
      }
      // The swarm pouring in from beyond the frame and out of the reactor.
      if (inrush) {
        inrush.draw(ctx, ultraInrushGain(p, ULTRA_INRUSH.entry), p * 3.09, 2.6, INRUSH_BOUNDS);
        ctx.globalCompositeOperation = "source-over";
      }
      // The finished standard suit burns into ULTRA.
      const [from, to] = ULTRA_ENTRY.burn;
      const u = (p - from) / (to - from);
      if (u <= 0) return;
      ctx.save();
      ctx.translate(prism.left, 0);
      burn.draw(ctx, Math.min(1, u), standard, target, p * 3.1);
      ctx.restore();
    },
    dispose() {
      for (const c of [mask, body, plate, ember]) c.width = c.height = 0;
      burn?.dispose();
      burn = null;
      blast?.dispose();
      blast = null;
      inrush?.dispose();
      inrush = null;
      particles = [];
      source = null;
    },
  };
}

// Cache only protruding wearer pixels. Each extremity clears on the same
// contact as its corresponding painted plate; a reverse seek restores it.
export function createRexonanceWearerFit(doc, size, under, figure, pieces, atlas) {
  const { width, height } = size;
  const make = () => Object.assign(doc.createElement("canvas"), { width, height });
  const excess = make(),
    fitted = make();
  const matte = excess.getContext("2d"),
    ctx = fitted.getContext("2d");
  const limbs = pieces
    .filter((p) => /^(?:arm-(?:bracer|cuff|fist)|boot-(?:foot|ankle|shin))-[lr]$/.test(p.id))
    .map((p) => {
      const margin = Math.ceil(width * 0.045);
      const x = Math.max(0, p.x - margin),
        y = Math.max(0, p.y - margin);
      return {
        x,
        y,
        w: Math.min(width - x, p.x + p.w + margin - x),
        h: Math.min(height - y, p.y + p.h + margin - y),
        at: p.contact,
      };
    });
  if (matte) {
    // The complete figure also contains ribbons and trailing decorations.
    // Their opacity must not shelter a bare finger beside a forming fist.
    matte.fillRect(0, 0, width, height);
    matte.globalCompositeOperation = "destination-out";
    if (atlas) {
      for (const p of pieces) {
        if (p.group === "arms" || p.group === "legs")
          matte.drawImage(atlas, p.ax, p.ay, p.w, p.h, p.x, p.y, p.w, p.h);
      }
    } else matte.drawImage(figure, 0, 0, width, height);
  }
  let last = -1;
  return {
    at(p) {
      if (!ctx || !matte || !limbs.some((l) => p >= l.at - 0.015)) return under;
      if (last === p) return fitted;
      last = p;
      ctx.clearRect(0, 0, width, height);
      ctx.drawImage(under, 0, 0, width, height);
      ctx.globalCompositeOperation = "destination-out";
      for (const l of limbs) {
        const alpha = smooth((p - l.at + 0.015) / 0.025);
        if (!alpha) continue;
        ctx.globalAlpha = alpha;
        ctx.drawImage(excess, l.x, l.y, l.w, l.h, l.x, l.y, l.w, l.h);
      }
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      return fitted;
    },
    dispose() {
      excess.width = excess.height = fitted.width = fitted.height = 0;
    },
  };
}
