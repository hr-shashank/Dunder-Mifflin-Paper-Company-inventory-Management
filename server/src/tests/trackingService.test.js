import test from "node:test";
import assert from "node:assert/strict";
import { isAllowedTransition, transitions } from "../services/trackingService.js";

test("shipment lifecycle allows only forward transitions", () => {
  assert.equal(isAllowedTransition("CREATED", "PICKED_UP"), true);
  assert.equal(isAllowedTransition("PICKED_UP", "IN_TRANSIT"), true);
  assert.equal(isAllowedTransition("IN_TRANSIT", "OUT_FOR_DELIVERY"), true);
  assert.equal(isAllowedTransition("OUT_FOR_DELIVERY", "DELIVERED"), true);
  assert.equal(isAllowedTransition("CREATED", "DELIVERED"), false);
  assert.equal(isAllowedTransition("DELIVERED", "IN_TRANSIT"), false);
  assert.deepEqual(transitions.DELIVERED, []);
});
