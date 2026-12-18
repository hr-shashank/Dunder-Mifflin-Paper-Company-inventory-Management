import { randomUUID } from "node:crypto";
import Shipment from "../models/Shipment.js";
import ShipmentEvent from "../models/ShipmentEvent.js";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";

const state = {
  running: false,
  paused: false,
  sessionId: null,
  startedAt: null,
  timer: null,
  busy: false
};

export function shouldSkipMovement(shipment, random = Math.random) {
  if (shipment.simulationBehavior === "REPORTING_OUTAGE") return true;
  return shipment.simulationBehavior === "DELAY_PRONE" && random() < 0.5;
}

function statusPayload() {
  return {
    running: state.running,
    paused: state.paused,
    sessionId: state.sessionId,
    startedAt: state.startedAt,
    intervalMs: env.SIMULATOR_INTERVAL_MS
  };
}

async function tick() {
  if (state.busy || !state.running || state.paused) return;
  state.busy = true;
  try {
    const shipments = await Shipment.find({
      isDemo: true,
      simulationSessionId: state.sessionId,
      currentStatus: { $ne: "DELIVERED" }
    }).limit(100);

    if (!shipments.length) {
      state.running = false;
      state.paused = false;
      if (state.timer) clearInterval(state.timer);
      state.timer = null;
      return;
    }

    for (const shipment of shipments) {
      if (shouldSkipMovement(shipment)) continue;
      const points = shipment.route || [];
      if (points.length < 2) continue;

      const nextIndex = Math.min(shipment.routeIndex + 1, points.length - 1);
      let nextStatus = shipment.currentStatus;
      if (nextStatus === "CREATED") nextStatus = "PICKED_UP";
      else if (nextStatus === "PICKED_UP") nextStatus = "IN_TRANSIT";
      else if (nextStatus === "IN_TRANSIT" && nextIndex >= points.length - 2) nextStatus = "OUT_FOR_DELIVERY";
      else if (nextStatus === "OUT_FOR_DELIVERY" && nextIndex === points.length - 1) nextStatus = "DELIVERED";

      const [longitude, latitude] = points[nextIndex].coordinates;
      const response = await fetch(`http://127.0.0.1:${env.PORT}/api/v1/tracking/events`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-simulator-key": env.SIMULATOR_API_KEY
        },
        body: JSON.stringify({
          eventId: `${state.sessionId}:${shipment.trackingId}:${randomUUID()}`,
          trackingId: shipment.trackingId,
          eventType: nextStatus === shipment.currentStatus ? "LOCATION_UPDATE" : "STATUS_UPDATE",
          status: nextStatus,
          location: { latitude, longitude },
          source: "SIMULATOR",
          timestamp: new Date().toISOString(),
          description: nextStatus === "DELIVERED"
            ? "Simulated delivery confirmed"
            : `Simulated movement update for ${shipment.trackingId}`,
          metadata: { simulated: true, routeIndex: nextIndex }
        })
      });

      if (!response.ok) {
        const detail = await response.text();
        throw new Error(`Event ingestion returned ${response.status}: ${detail}`);
      }
      await Shipment.updateOne({ _id: shipment._id, simulationSessionId: state.sessionId }, { $set: { routeIndex: nextIndex } });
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

export async function startSimulation() {
  if (state.running && !state.paused) throw new ApiError(409, "Simulation is already running", "SIMULATION_RUNNING");
  if (!state.sessionId) state.sessionId = randomUUID();
  const eligible = await Shipment.exists({ isDemo: true, currentStatus: { $ne: "DELIVERED" } });
  if (!eligible) throw new ApiError(409, "There are no active demo shipments to simulate", "NO_DEMO_SHIPMENTS");
  await Shipment.updateMany(
    { isDemo: true, currentStatus: { $ne: "DELIVERED" }, simulationSessionId: null },
    { $set: { simulationSessionId: state.sessionId } }
  );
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
  io?.to("operations").emit("simulation.reset");
  return { ...statusPayload(), resetCount: shipments.length };
}

export function getSimulationStatus() {
  return statusPayload();
}
