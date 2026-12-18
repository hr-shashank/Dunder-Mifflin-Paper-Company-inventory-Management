import { randomUUID } from "node:crypto";
import Shipment from "../models/Shipment.js";
import ShipmentEvent from "../models/ShipmentEvent.js";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

export const SIMULATED_MINUTES_PER_TICK = 15;
export const DEFAULT_DRIVER_SCHEDULE = Object.freeze({
  launchDelayMinutes: 0,
  driveMinutesBeforeBreak: 30,
  breakDurationMinutes: 15
});

const state = {
  running: false,
  paused: false,
  sessionId: null,
  startedAt: null,
  timer: null,
  busy: false,
  tickNumber: 0,
  driverSchedule: { ...DEFAULT_DRIVER_SCHEDULE },
  driverProgress: new Map()
};

export function shouldSkipMovement(shipment, random = Math.random) {
  if (shipment.simulationBehavior === "REPORTING_OUTAGE") return true;
  return shipment.simulationBehavior === "DELAY_PRONE" && random() < 0.5;
}

export function getDriverMovementDecision({
  tickNumber,
  schedule = DEFAULT_DRIVER_SCHEDULE,
  progress = { driveTicks: 0, breakTicksRemaining: 0 }
}) {
  const launchDelayTicks = Math.ceil(schedule.launchDelayMinutes / SIMULATED_MINUTES_PER_TICK);
  if (tickNumber <= launchDelayTicks) {
    return { canMove: false, reason: "LAUNCH_DELAY", progress };
  }

  if (progress.breakTicksRemaining > 0) {
    return {
      canMove: false,
      reason: "BREAK",
      progress: { ...progress, breakTicksRemaining: progress.breakTicksRemaining - 1 }
    };
  }

  const driveTicksBeforeBreak = Math.ceil(schedule.driveMinutesBeforeBreak / SIMULATED_MINUTES_PER_TICK);
  if (progress.driveTicks >= driveTicksBeforeBreak) {
    const breakTicks = Math.ceil(schedule.breakDurationMinutes / SIMULATED_MINUTES_PER_TICK);
    if (breakTicks > 0) {
      return {
        canMove: false,
        reason: "BREAK",
        progress: { driveTicks: 0, breakTicksRemaining: breakTicks - 1 }
      };
    }
    return { canMove: true, reason: null, progress: { driveTicks: 0, breakTicksRemaining: 0 } };
  }

  return { canMove: true, reason: null, progress };
}

function statusPayload() {
  return {
    running: state.running,
    paused: state.paused,
    sessionId: state.sessionId,
    startedAt: state.startedAt,
    intervalMs: env.SIMULATOR_INTERVAL_MS,
    driverSchedule: state.driverSchedule,
    simulatedMinutesPerTick: SIMULATED_MINUTES_PER_TICK
  };
}

async function submitTrackingEvent(shipment, nextStatus, nextIndex, coordinates, description) {
  const [longitude, latitude] = coordinates;
  const eventType = nextStatus === shipment.currentStatus ? "LOCATION_UPDATE" : "STATUS_UPDATE";
  const response = await fetch(`http://127.0.0.1:${env.PORT}/api/v1/tracking/events`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-simulator-key": env.SIMULATOR_API_KEY
    },
    body: JSON.stringify({
      eventId: `${state.sessionId}:${shipment.trackingId}:${randomUUID()}`,
      trackingId: shipment.trackingId,
      eventType,
      ...(eventType === "STATUS_UPDATE" ? { status: nextStatus } : {}),
      location: { latitude, longitude },
      source: "SIMULATOR",
      timestamp: new Date().toISOString(),
      description,
      metadata: { simulated: true, routeIndex: nextIndex }
    })
  });

  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`Event ingestion returned ${response.status}: ${detail}`);
  }
}

async function tick() {
  if (state.busy || !state.running || state.paused) return;
  state.busy = true;
  try {
    state.tickNumber += 1;
    const shipments = await Shipment.find({
      isDemo: true,
      simulationSessionId: state.sessionId,
      currentStatus: { $ne: "DELIVERED" }
    }).sort({ expectedDeliveryAt: 1 }).limit(100);

    if (!shipments.length) {
      state.running = false;
      state.paused = false;
      if (state.timer) clearInterval(state.timer);
      state.timer = null;
      return;
    }

    const driverDecisions = new Map();
    const driversThatMoved = new Set();
    for (const shipment of shipments) {
      const points = shipment.route || [];
      if (points.length < 2) continue;

      const driverId = shipment.assignedDriver?.toString();
      if (driverId) {
        let decision = driverDecisions.get(driverId);
        if (!decision) {
          decision = getDriverMovementDecision({
            tickNumber: state.tickNumber,
            schedule: state.driverSchedule,
            progress: state.driverProgress.get(driverId)
          });
          driverDecisions.set(driverId, decision);
          state.driverProgress.set(driverId, decision.progress);
        }
        if (!decision.canMove) {
          if (shipment.simulationBehavior !== "REPORTING_OUTAGE") {
            const currentIndex = Math.min(shipment.routeIndex, points.length - 1);
            const coordinates = shipment.currentLocation?.coordinates || points[currentIndex].coordinates;
            const description = decision.reason === "BREAK"
              ? "Simulated driver resting during a scheduled break"
              : "Simulated driver waiting for the scheduled launch";
            await submitTrackingEvent(shipment, shipment.currentStatus, shipment.routeIndex, coordinates, description);
          }
          continue;
        }
      }

      if (shouldSkipMovement(shipment)) continue;

      const nextIndex = Math.min(shipment.routeIndex + 1, points.length - 1);
      let nextStatus = shipment.currentStatus;
      if (nextStatus === "CREATED") nextStatus = "PICKED_UP";
      else if (nextStatus === "PICKED_UP") nextStatus = "IN_TRANSIT";
      else if (nextStatus === "IN_TRANSIT" && nextIndex >= points.length - 2) nextStatus = "OUT_FOR_DELIVERY";
      else if (nextStatus === "OUT_FOR_DELIVERY" && nextIndex === points.length - 1) nextStatus = "DELIVERED";

      const description = nextStatus === "DELIVERED"
        ? "Simulated delivery confirmed"
        : `Simulated movement update for ${shipment.trackingId}`;
      await submitTrackingEvent(shipment, nextStatus, nextIndex, points[nextIndex].coordinates, description);
      await Shipment.updateOne({ _id: shipment._id, simulationSessionId: state.sessionId }, { $set: { routeIndex: nextIndex } });
      if (driverId && !driversThatMoved.has(driverId)) {
        const progress = state.driverProgress.get(driverId);
        state.driverProgress.set(driverId, { ...progress, driveTicks: progress.driveTicks + 1 });
        driversThatMoved.add(driverId);
      }
    }
  } finally {
    state.busy = false;
  }
}

function armTimer() {
  if (state.timer) clearInterval(state.timer);
  state.timer = setInterval(() => {
    tick().catch((error) => console.error("Shipment simulation tick failed:", error));
  }, env.SIMULATOR_INTERVAL_MS);
  state.timer.unref();
}

export async function startSimulation(driverSchedule = DEFAULT_DRIVER_SCHEDULE) {
  if (state.running && !state.paused) throw new ApiError(409, "Simulation is already running", "SIMULATION_RUNNING");
  if (!state.sessionId) {
    state.sessionId = randomUUID();
    state.tickNumber = 0;
    state.driverProgress.clear();
  }
  const eligible = await Shipment.exists({ isDemo: true, currentStatus: { $ne: "DELIVERED" } });
  if (!eligible) throw new ApiError(409, "There are no active demo shipments to simulate", "NO_DEMO_SHIPMENTS");
  await Shipment.updateMany(
    { isDemo: true, currentStatus: { $ne: "DELIVERED" }, simulationSessionId: null },
    { $set: { simulationSessionId: state.sessionId } }
  );
  state.driverSchedule = { ...driverSchedule };
  state.running = true;
  state.paused = false;
  state.startedAt ||= new Date();
  armTimer();
  await tick();
  return statusPayload();
}

export function pauseSimulation() {
  if (!state.running || state.paused) throw new ApiError(409, "Simulation is not running", "SIMULATION_NOT_RUNNING");
  state.paused = true;
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
  return statusPayload();
}

export async function resumeSimulation() {
  if (!state.running || !state.paused) throw new ApiError(409, "Simulation is not paused", "SIMULATION_NOT_PAUSED");
  state.paused = false;
  armTimer();
  await tick();
  return statusPayload();
}

export async function resetSimulation(io) {
  if (state.timer) clearInterval(state.timer);
  state.timer = null;
  state.running = false;
  state.paused = false;
  const filter = { isDemo: true };
  if (state.sessionId) filter.simulationSessionId = state.sessionId;
  const shipments = await Shipment.find(filter);
  for (const shipment of shipments) {
    shipment.currentStatus = "CREATED";
    shipment.trackingHealth = "FRESH";
    shipment.routeIndex = 0;
    shipment.currentLocation = shipment.route[0] || null;
    shipment.lastLocationUpdate = null;
    shipment.actualDeliveryAt = null;
    shipment.simulationSessionId = null;
    await shipment.save();
    await ShipmentEvent.create({
      eventId: `RESET-${state.sessionId || "initial"}-${shipment._id}-${randomUUID()}`,
      shipmentId: shipment._id,
      eventType: "DRIVER_NOTE",
      eventTimestamp: new Date(),
      eventDescription: "Demo simulation reset; prior events remain in the audit history.",
      eventSource: "SYSTEM",
      metadata: { simulationReset: true }
    });
  }
  state.sessionId = null;
  state.startedAt = null;
  state.tickNumber = 0;
  state.driverSchedule = { ...DEFAULT_DRIVER_SCHEDULE };
  state.driverProgress.clear();
  io?.to("operations").emit("simulation.reset");
  return { ...statusPayload(), resetCount: shipments.length };
}

export function getSimulationStatus() {
  return statusPayload();
}
