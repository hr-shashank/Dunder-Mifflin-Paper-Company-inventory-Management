import test from "node:test";
import assert from "node:assert/strict";
import { shouldSkipMovement } from "../services/simulationService.js";

test("normal demo shipments always advance", () => {
  assert.equal(shouldSkipMovement({ simulationBehavior: "NORMAL" }, () => 0), false);
});

test("delay-prone shipments pause randomly between route updates", () => {
  assert.equal(shouldSkipMovement({ simulationBehavior: "DELAY_PRONE" }, () => 0.49), true);
  assert.equal(shouldSkipMovement({ simulationBehavior: "DELAY_PRONE" }, () => 0.5), false);
});

test("reporting-outage shipments never emit simulated movement", () => {
  assert.equal(shouldSkipMovement({ simulationBehavior: "REPORTING_OUTAGE" }, () => 0), true);
  assert.equal(shouldSkipMovement({ simulationBehavior: "REPORTING_OUTAGE" }, () => 0.99), true);
});
