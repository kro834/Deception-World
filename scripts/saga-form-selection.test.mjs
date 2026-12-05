import assert from "node:assert/strict";
import test from "node:test";
import {
  getFarFromStage,
  getIllusionculumForm,
  getMetaUnitasStage,
  setFarFromStage,
  setIllusionculumForm,
  setMetaUnitasStage,
} from "../src/lib/saga-form-selection.ts";

test("special saga selections keep their own defaults and updates", () => {
  assert.equal(getFarFromStage(), "middle");
  assert.equal(getMetaUnitasStage(), "middle");
  assert.equal(getIllusionculumForm(), "standard");

  setFarFromStage("ultra");
  assert.equal(getFarFromStage(), "ultra");
  assert.equal(getMetaUnitasStage(), "middle");
  assert.equal(getIllusionculumForm(), "standard");

  setMetaUnitasStage("ultra");
  assert.equal(getFarFromStage(), "ultra");
  assert.equal(getMetaUnitasStage(), "ultra");
  assert.equal(getIllusionculumForm(), "standard");

  setIllusionculumForm("ultraMore");
  assert.equal(getFarFromStage(), "ultra");
  assert.equal(getMetaUnitasStage(), "ultra");
  assert.equal(getIllusionculumForm(), "ultraMore");
});
