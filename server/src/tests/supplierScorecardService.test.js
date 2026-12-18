import test from "node:test";
import assert from "node:assert/strict";
import { calculateSupplierScorecard } from "../services/supplierScorecardService.js";

test("supplier scorecard leaves suppliers without delivery history unrated", () => {
  assert.deepEqual(calculateSupplierScorecard(), {
    shipmentCount: 0,
    deliveredCount: 0,
    completionRate: null,
    onTimeDeliveryCount: 0,
    onTimeSampleCount: 0,
    onTimeRate: null,
    reliabilityScore: null,
    historicalDelayRate: null,
    delayEstimateMethod: "INSUFFICIENT_HISTORY",
    lateDeliveryCount: 0,
    averageLateHours: null
  });
});

test("supplier scorecard calculates completion and timeliness from available deliveries", () => {
  const scorecard = calculateSupplierScorecard({
    shipmentCount: 10,
    deliveredCount: 6,
    onTimeDeliveryCount: 3,
    onTimeSampleCount: 5,
    lateDeliveryCount: 2,
    averageLateHours: 4.26
  });

  assert.equal(scorecard.completionRate, 60);
  assert.equal(scorecard.onTimeRate, 60);
  assert.equal(scorecard.reliabilityScore, 60);
  assert.equal(scorecard.historicalDelayRate, 40);
  assert.equal(scorecard.delayEstimateMethod, "OBSERVED_DELIVERY_FREQUENCY");
  assert.equal(scorecard.lateDeliveryCount, 2);
  assert.equal(scorecard.averageLateHours, 4.3);
});
