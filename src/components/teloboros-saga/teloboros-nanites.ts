/** Orthographic views baked from scripts/blender/teloboros_nanites.py.
 * Columns turn from the service shoe to the enamel face. Within each finish
 * the three rows show the jaws reaching, folding and locking over the keel. */
export const TELOBOROS_CELL_ATLAS = "/teloboros-saga/astra18-cells.webp";
const TONES = { ice: 0, ruby: 1, gold: 2, violet: 3 } as const;
export type NaniteTone = keyof typeof TONES;
const ENAMELS = ["#42c9fb", "#f55176", "#ffc666", "#a28aff"];
const EDGE_LIGHTS = ["#c6faff", "#ffd6df", "#fff2c6", "#e8deff"];
const COLUMNS = 7;
const ROWS = 12;
const clamp = (value: number) => Math.max(0, Math.min(1, value));

export function naniteCell(roll: number, closure: number, tone: NaniteTone) {
  const column = Math.round(clamp((roll + 1) / 2) * (COLUMNS - 1));
  const row = TONES[tone] * 3 + Math.round(clamp(closure) * 2);
  return row * COLUMNS + column;
}

let atlas: HTMLCanvasElement | HTMLImageElement | null = null;
let loading: HTMLImageElement | null = null;
let fallback: HTMLCanvasElement | null = null;
const readyListeners = new Set<() => void>();

export function onTeloborosNanitesReady(callback: () => void) {
  if (!atlas) readyListeners.add(callback);
  return () => { readyListeners.delete(callback); };
}

function requestAtlas() {
  if (atlas || loading || typeof Image === "undefined") return;
  const sheet = new Image();
  loading = sheet;
  sheet.decoding = "async";
  const finish = (success: boolean) => {
    sheet.onload = sheet.onerror = null;
    loading = null;
    if (!success) return;
    // Freeze the decoded pixels at 1:1. WebKit can sample the same small
    // rotated subrect of a decoded Image differently after other draws.
    atlas = sheet;
    try {
      const surface = document.createElement("canvas");
      surface.width = sheet.naturalWidth;
      surface.height = sheet.naturalHeight;
      const context = surface.getContext("2d");
      if (context) {
        context.drawImage(sheet, 0, 0);
        atlas = surface;
      }
    } catch { /* The decoded image remains usable if an extra surface cannot be allocated. */ }
    fallback = null;
    const listeners = [...readyListeners];
    readyListeners.clear();
    for (const notify of listeners) notify();
  };
  sheet.onerror = () => finish(false);
  sheet.onload = () => {
    const valid = sheet.naturalWidth === COLUMNS * 64 && sheet.naturalHeight === ROWS * 64;
    if (!valid || typeof sheet.decode !== "function") finish(valid);
    else void sheet.decode().then(() => finish(true), () => finish(false));
  };
  sheet.src = TELOBOROS_CELL_ATLAS;
}

// The same handed jaw and rear shoe remain legible if the optional sheet is
// still in flight or fails. Build this small sheet once, outside the hot loop.
function makeFallback() {
  const surface = document.createElement("canvas");
  const tile = 24;
  surface.width = COLUMNS * tile;
  surface.height = ROWS * tile;
  const g = surface.getContext("2d");
  if (!g) return null;
  for (let row = 0; row < ROWS; row++) {
    const tone = Math.floor(row / 3);
    const lock = (row % 3) / 2;
    for (let column = 0; column < COLUMNS; column++) {
      const roll = column / 3 - 1;
      g.save();
      g.translate((column + 0.5) * tile, (row + 0.5) * tile);
      g.scale(0.28 + 0.72 * Math.abs(roll), 1);
      g.fillStyle = "#48586a";
      g.beginPath();
      g.moveTo(0, -8); g.lineTo(5, -2); g.lineTo(4, 4);
      g.lineTo(0, 8); g.lineTo(-4, 4); g.lineTo(-5, -2);
      g.closePath(); g.fill();
      if (roll < -0.1) {
        g.fillStyle = "#d7b080";
        g.fillRect(-2.6, -5, 1.2, 9); g.fillRect(1.4, -5, 1.2, 9);
      } else {
        g.rotate(lock * 0.52);
        for (let wing = 0; wing < 3; wing++) {
          g.fillStyle = ENAMELS[tone];
          g.strokeStyle = EDGE_LIGHTS[tone];
          g.lineWidth = 0.8;
          g.beginPath();
          g.moveTo(1.8, -2.8); g.lineTo(5.5, -4); g.lineTo(9.6 - 2.2 * lock, -0.4);
          g.lineTo(7.3 - 1.2 * lock, 5.7); g.lineTo(4.2, 2.4); g.lineTo(2.1, 0.8);
          g.closePath(); g.fill(); g.stroke();
          g.rotate(2 * Math.PI / 3);
        }
        g.fillStyle = EDGE_LIGHTS[tone];
        g.fillRect(-1.5, -1.5, 3, 3);
      }
      g.restore();
    }
  }
  return surface;
}

export type TeloborosNanites = {
  draw: (
    ctx: CanvasRenderingContext2D, x: number, y: number, diameter: number,
    angle: number, roll: number, closure: number, tone: NaniteTone, energy: number,
  ) => void;
};

const nanites: TeloborosNanites = {
  draw(ctx, x, y, diameter, angle, roll, closure, tone, energy) {
    if (diameter <= 0) return;
    const sheet = atlas ?? fallback;
    if (!sheet) return;
    const tile = sheet.width / COLUMNS;
    const cell = naniteCell(roll, closure, tone);
    const pulse = clamp(energy);
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.globalAlpha *= 0.83 + 0.17 * pulse;
    ctx.drawImage(sheet, (cell % COLUMNS) * tile, Math.floor(cell / COLUMNS) * tile,
      tile, tile, -diameter / 2, -diameter / 2, diameter, diameter);
    if (pulse > 0.55 && roll > 0.22) {
      const radius = diameter * 0.067 * pulse;
      ctx.globalAlpha *= (pulse - 0.55) / 0.45;
      ctx.fillStyle = EDGE_LIGHTS[TONES[tone]];
      ctx.fillRect(-radius * roll, -radius, radius * 2 * roll, radius * 2);
    }
    ctx.restore();
  },
};

export function createTeloborosNanites(): TeloborosNanites | null {
  if (typeof document === "undefined") return null;
  requestAtlas();
  if (!atlas && !fallback) fallback = makeFallback();
  return nanites;
}
