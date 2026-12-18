import test from "node:test";
import assert from "node:assert/strict";
import {
  getDriverMovementDecision,
  shouldSkipMovement,
  SIMULATED_MINUTES_PER_TICK
} from "../services/simulationService.js";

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

test("driver launch delay postpones assigned shipment movement", () => {
  const schedule = {
    launchDelayMinutes: SIMULATED_MINUTES_PER_TICK * 2,
    driveMinutesBeforeBreak: 60,
    breakDurationMinutes: 15
  };
  const firstTick = getDriverMovementDecision({ tickNumber: 1, schedule });
  const secondTick = getDriverMovementDecision({ tickNumber: 2, schedule });
  const thirdTick = getDriverMovementDecision({ tickNumber: 3, schedule });

  assert.equal(firstTick.reason, "LAUNCH_DELAY");
  assert.equal(secondTick.reason, "LAUNCH_DELAY");
  assert.equal(thirdTick.canMove, true);
});

test("driver takes the configured break after driving and resumes when it ends", () => {
  const schedule = {
    launchDelayMinutes: 0,
    driveMinutesBeforeBreak: SIMULATED_MINUTES_PER_TICK * 2,
    breakDurationMinutes: SIMULATED_MINUTES_PER_TICK * 2
  };
  let progress = { driveTicks: 0, breakTicksRemaining: 0 };

  for (const tickNumber of [1, 2]) {
    const decision = getDriverMovementDecision({ tickNumber, schedule, progress });
    assert.equal(decision.canMove, true);
    progress = { ...decision.progress, driveTicks: decision.progress.driveTicks + 1 };
  }

  const breakStart = getDriverMovementDecision({ tickNumber: 3, schedule, progress });
  assert.equal(breakStart.reason, "BREAK");
  progress = breakStart.progress;

  const breakEnd = getDriverMovementDecision({ tickNumber: 4, schedule, progress });
  assert.equal(breakEnd.reason, "BREAK");
  progress = breakEnd.progress;

  const resumed = getDriverMovementDecision({ tickNumber: 5, schedule, progress });
  assert.equal(resumed.canMove, true);
});
