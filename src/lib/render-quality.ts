export const RENDER_QUALITY_KEY = "deception-world:render-quality:v1";
export const RENDER_QUALITY_HISTORY_KEY = "deceptionWorldRenderQualityV1";
export type RenderQuality = "high" | "lightweight";
type QualityHistory = Pick<History, "state" | "replaceState">;
type Choice = { quality: RenderQuality; revision: number };
const valid = (value: unknown): value is RenderQuality =>
  value === "high" || value === "lightweight";
const historySource = (history?: QualityHistory) =>
  history ?? (typeof window === "undefined" ? undefined : window.history);
function choice(value: unknown): Choice | undefined {
  if (valid(value)) return { quality: value, revision: 0 };
  if (typeof value === "string") {
    try {
      // Match the pre-paint gate by decoding the stored record once.
      value = JSON.parse(value);
    } catch {
      return undefined;
    }
  }
  if (
    value &&
    typeof value === "object" &&
    "quality" in value &&
    "revision" in value &&
    valid(value.quality) &&
    typeof value.revision === "number" &&
    Number.isFinite(value.revision)
  )
    return value as Choice;
  return undefined;
}
function savedChoices(storage?: Pick<Storage, "getItem">, history?: QualityHistory) {
  let entry: Choice | undefined;
  let saved: Choice | undefined;
  try {
    entry = choice(historySource(history)?.state?.[RENDER_QUALITY_HISTORY_KEY]);
  } catch {
    /* independent fallback */
  }
  try {
    saved = choice(
      (storage ?? (typeof window === "undefined" ? undefined : window.localStorage))?.getItem(
        RENDER_QUALITY_KEY,
      ),
    );
  } catch {
    /* entry can survive reload */
  }
  const active = entry && (!saved || entry.revision > saved.revision) ? entry : saved;
  return { entry, saved, active };
}
export function readRenderQuality(
  storage?: Pick<Storage, "getItem">,
  history?: QualityHistory,
): RenderQuality {
  return savedChoices(storage, history).active?.quality ?? "high";
}

function writeSavedChoice(choice: Choice, storage?: Pick<Storage, "setItem">): boolean {
  try {
    const target = storage ?? (typeof window === "undefined" ? undefined : window.localStorage);
    target?.setItem(RENDER_QUALITY_KEY, JSON.stringify(choice));
    return Boolean(target);
  } catch {
    return false;
  }
}

function writeEntryChoice(choice: Choice | undefined, history?: QualityHistory): boolean {
  try {
    const target = historySource(history);
    if (!target) return false;
    const state = { ...(target.state && typeof target.state === "object" ? target.state : {}) };
    if (choice) state[RENDER_QUALITY_HISTORY_KEY] = choice;
    else delete state[RENDER_QUALITY_HISTORY_KEY];
    target.replaceState(state, "");
    return true;
  } catch {
    return false;
  }
}

/** A reselected quality needs no reload. Retry storage for the active history fallback. */
export function confirmRenderQuality(
  quality: RenderQuality,
  storage?: Pick<Storage, "getItem" | "setItem">,
  history?: QualityHistory,
): boolean {
  const { entry, active } = savedChoices(storage, history);
  if ((active?.quality ?? "high") !== quality) return false;
  // An older saved value with the same quality still has an obsolete revision.
  if (entry && active === entry && writeSavedChoice(entry, storage))
    writeEntryChoice(undefined, history);
  return true;
}

let lastRevision = 0;
/** Global successful choices supersede older entry fallbacks, including Back.
 * Only failed storage writes create entry fallbacks; router fields are retained. */
export function saveRenderQuality(
  quality: RenderQuality,
  storage?: Pick<Storage, "setItem">,
  root?: HTMLElement,
  history?: QualityHistory,
): boolean {
  const prior = savedChoices(storage as Pick<Storage, "getItem"> | undefined, history);
  const next: Choice = {
    quality,
    revision: Math.max(
      Date.now(),
      lastRevision + 1,
      (prior.saved?.revision ?? 0) + 1,
      (prior.entry?.revision ?? 0) + 1,
    ),
  };
  lastRevision = next.revision;
  const storageSaved = writeSavedChoice(next, storage);
  const entrySaved = writeEntryChoice(storageSaved ? undefined : next, history);
  if (!storageSaved && !entrySaved) return false;
  const html = root ?? (typeof document === "undefined" ? undefined : document.documentElement);
  if (quality === "lightweight") html?.setAttribute("data-world-effects", "economy");
  else html?.removeAttribute("data-world-effects");
  return true;
}
