import type { FarFromStageKey } from "./far-from-saga-artwork.ts";
import type { IllusionculumFormKey } from "./illusionculum-saga-artwork.ts";
import type { MetaUnitasStageKey } from "./meta-unitas-saga-artwork.ts";

// A route component unmounts during in-app navigation; these slots keep each
// page's own selection until that document is unloaded. A fresh load uses
// the authored defaults below.
let farFromStage: FarFromStageKey = "middle";
let metaUnitasStage: MetaUnitasStageKey = "middle";
let illusionculumForm: IllusionculumFormKey = "standard";

export function getFarFromStage(): FarFromStageKey {
  return farFromStage;
}

export function setFarFromStage(stage: FarFromStageKey): void {
  farFromStage = stage;
}

export function getMetaUnitasStage(): MetaUnitasStageKey {
  return metaUnitasStage;
}

export function setMetaUnitasStage(stage: MetaUnitasStageKey): void {
  metaUnitasStage = stage;
}

export function getIllusionculumForm(): IllusionculumFormKey {
  return illusionculumForm;
}

export function setIllusionculumForm(form: IllusionculumFormKey): void {
  illusionculumForm = form;
}
