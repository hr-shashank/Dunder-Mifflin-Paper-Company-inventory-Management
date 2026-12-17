import Shipment from "../models/Shipment.js";
import Notification from "../models/Notification.js";
import ShipmentEvent from "../models/ShipmentEvent.js";
import { env } from "../config/env.js";

const activeStatuses = ["CREATED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"];

async function createAlert(shipment, alertType, severity, message, deduplicationKey, io) {
  const existed = await Notification.exists({ deduplicationKey });
  const notification = await Notification.findOneAndUpdate(
    { deduplicationKey },
    {
      $setOnInsert: {
        shipmentId: shipment._id,
        alertType,
        severity,
        message,
        deduplicationKey
      }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  if (!existed) {
    io?.to("operations").emit("shipment.alert.created", notification);
    if (alertType === "DELAYED") io?.to("operations").emit("shipment.delayed", notification);
    if (alertType === "STALE_TRACKING") io?.to("operations").emit("shipment.missing", notification);
  }
}

export async function runMonitoringCheck(io) {
  const now = new Date();
  const shipments = await Shipment.find({ currentStatus: { $in: activeStatuses } });

  for (const shipment of shipments) {
    if (shipment.expectedDeliveryAt < now) {
      await createAlert(
        shipment,
        "DELAYED",
        "WARNING",
        `Shipment ${shipment.trackingId} is past its expected delivery time.`,
        `${shipment._id}:DELAYED`,
        io
      );
    }

    const lastUpdate = shipment.lastLocationUpdate || shipment.createdAt;
    const stale = now.getTime() - lastUpdate.getTime() > env.STALE_AFTER_MINUTES * 60_000;
    if (stale) {
      if (shipment.trackingHealth !== "STALE") {
        shipment.trackingHealth = "STALE";
        await shipment.save();
        await ShipmentEvent.create({
          eventId: `STALE-${shipment._id}-${lastUpdate.getTime()}`,
          shipmentId: shipment._id,
          eventType: "DRIVER_NOTE",
          eventTimestamp: now,
          eventDescription: "Tracking has gone quiet; investigate the last known location.",
          eventSource: "SYSTEM",
          metadata: { health: "STALE", lastLocationUpdate: lastUpdate }
        });
        io?.to("operations").emit("shipment.updated", { shipment: shipment.toObject() });
      }
      await createAlert(
        shipment,
        "STALE_TRACKING",
        "CRITICAL",
        `No recent location report for ${shipment.trackingId}. This indicates stale tracking, not confirmed loss.`,
        `${shipment._id}:STALE:${lastUpdate.getTime()}`,
        io
      );
    }
  }
}

export function startMonitoring(io) {
  let busy = false;
  runMonitoringCheck(io).catch((error) => console.error("Initial shipment monitoring check failed:", error));
  const timer = setInterval(async () => {
    if (busy) return;
    busy = true;
    try {
      await runMonitoringCheck(io);
    } catch (error) {
      console.error("Shipment monitoring check failed:", error);
    } finally {
      busy = false;
    }
  }, env.MONITOR_INTERVAL_MS);
  timer.unref();
  return () => clearInterval(timer);
}
