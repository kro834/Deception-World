import { createEntryPlayback } from "./entry-playback.ts";
import type { TeloborosForm } from "./teloboros-artwork.ts";

// Keep the reader's choice across navigation within the current tab.
// A fresh document starts with マックス, including the server-rendered page.
let selected: TeloborosForm = "max";

export function getTeloborosForm(): TeloborosForm {
  return selected;
}

export function selectTeloborosForm(form: TeloborosForm) {
  selected = form;
}

export function createTeloborosEntryPlayback() {
  return Object.assign(createEntryPlayback(), { form: getTeloborosForm() });
}

export type TeloborosEntryPlayback = ReturnType<typeof createTeloborosEntryPlayback>;
