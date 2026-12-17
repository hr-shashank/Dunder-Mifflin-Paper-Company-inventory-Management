import mongoose from "mongoose";
import Shipment from "../models/Shipment.js";
import ShipmentEvent from "../models/ShipmentEvent.js";
import { ApiError } from "../utils/ApiError.js";

export const transitions = Object.freeze({
  CREATED: ["PICKED_UP"],
  PICKED_UP: ["IN_TRANSIT"],
  IN_TRANSIT: ["OUT_FOR_DELIVERY"],
  OUT_FOR_DELIVERY: ["DELIVERED"],
  DELIVERED: []
});

export function isAllowedTransition(previous, next) {
  return Boolean(transitions[previous]?.includes(next));
}

export async function ingestTrackingEvent(input, io) {
  const session = await mongoose.startSession();
  let outcome;

  try {
    await session.withTransaction(async () => {
      const duplicate = await ShipmentEvent.findOne({ eventId: input.eventId }).session(session);
      if (duplicate) {
        outcome = { duplicate: true, event: duplicate };
        return;
      }

      const shipment = await Shipment.findOne({ trackingId: input.trackingId }).session(session);
      if (!shipment) throw new ApiError(404, "Shipment not found", "SHIPMENT_NOT_FOUND");

      const eventTime = new Date(input.timestamp);
      const newestRelevantTime = shipment.lastLocationUpdate || shipment.updatedAt;
      if (eventTime.getTime() < newestRelevantTime.getTime()) {
        throw new ApiError(409, "Event is older than the latest shipment update", "STALE_EVENT");
      }

      if (input.status && input.status !== shipment.currentStatus && !isAllowedTransition(shipment.currentStatus, input.status)) {
        throw new ApiError(409, `Transition ${shipment.currentStatus} → ${input.status} is not allowed`, "INVALID_STATUS_TRANSITION");
      }

      const previousStatus = shipment.currentStatus;
      const event = new ShipmentEvent({
        eventId: input.eventId,
        shipmentId: shipment._id,
        eventType: input.eventType,
        previousStatus: input.status && input.status !== previousStatus ? previousStatus : null,
        newStatus: input.status || null,
        location: input.location
          ? { type: "Point", coordinates: [input.location.longitude, input.location.latitude] }
          : undefined,
        eventTimestamp: eventTime,
        eventDescription: input.description,
        eventSource: input.source,
        metadata: input.metadata || {}
      });
      await event.save({ session });

      if (input.status) shipment.currentStatus = input.status;
      if (input.location) {
        shipment.currentLocation = {
          type: "Point",
          coordinates: [input.location.longitude, input.location.latitude]
        };
        shipment.lastLocationUpdate = eventTime;
        shipment.trackingHealth = "FRESH";
      }
      if (input.status === "DELIVERED") shipment.actualDeliveryAt = eventTime;
      await shipment.save({ session });

      outcome = { duplicate: false, event, shipment: shipment.toObject() };
    });
  } finally {
    await session.endSession();
  }

  if (!outcome.duplicate && io) {
    const payload = { event: outcome.event.toObject(), shipment: outcome.shipment };
    io.to("operations").emit("shipment.updated", payload);
    if (outcome.shipment.customerId) {
      io.to(`customer:${outcome.shipment.customerId}`).emit("shipment.updated", payload);
    }
    if (outcome.shipment.assignedDriver) {
      io.to(`user:${outcome.shipment.assignedDriver}`).emit("shipment.updated", payload);
    }
    if (outcome.event.newStatus && outcome.event.newStatus !== outcome.event.previousStatus) {
      io.to(`shipment:${outcome.shipment._id}`).emit("shipment.status.updated", payload);
      if (outcome.event.newStatus === "DELIVERED") {
        io.to("operations").emit("shipment.delivered", payload);
        if (outcome.shipment.customerId) io.to(`customer:${outcome.shipment.customerId}`).emit("shipment.delivered", payload);
        if (outcome.shipment.assignedDriver) io.to(`user:${outcome.shipment.assignedDriver}`).emit("shipment.delivered", payload);
      }
    }
    if (outcome.event.location) {
      io.to(`shipment:${outcome.shipment._id}`).emit("shipment.location.updated", payload);
    }
  }

  return outcome;
}
