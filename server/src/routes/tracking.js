import { Router } from "express";
import { env } from "../config/env.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { requireAuth } from "../middleware/auth.js";
import Shipment from "../models/Shipment.js";
import ShipmentEvent from "../models/ShipmentEvent.js";
import { assertShipmentAccess } from "../services/permissions.js";
import { ingestTrackingEvent } from "../services/trackingService.js";
import { eventSchema } from "../validators/tracking.js";
import { ApiError } from "../utils/ApiError.js";

const router = Router();

function authenticateIngestion(req, res, next) {
  if (req.get("x-simulator-key") === env.SIMULATOR_API_KEY) {
    req.eventSource = "SIMULATOR";
    return next();
  }
  return requireAuth(req, res, next);
}

router.post("/events", authenticateIngestion, asyncHandler(async (req, res) => {
  const input = eventSchema.parse(req.body);
  if (req.eventSource !== "SIMULATOR" && input.source === "SIMULATOR") {
    throw new ApiError(403, "Only the simulator may submit simulator events", "FORBIDDEN_EVENT_SOURCE");
  }

  const shipment = await Shipment.findOne({ trackingId: input.trackingId });
  if (!shipment) throw new ApiError(404, "Shipment not found", "SHIPMENT_NOT_FOUND");
  if (req.user) {
    assertShipmentAccess(req.user, shipment);
    if (!["ADMIN", "LOGISTICS_MANAGER", "DRIVER"].includes(req.user.role)) {
      throw new ApiError(403, "You cannot submit tracking events", "FORBIDDEN");
    }
    if (req.user.role === "DRIVER" && String(shipment.assignedDriver || "") !== String(req.user._id)) {
      throw new ApiError(403, "This shipment is not assigned to you", "FORBIDDEN");
    }
  }

  const normalized = {
    ...input,
    source: req.eventSource === "SIMULATOR" ? "SIMULATOR" : "USER"
  };
  const outcome = await ingestTrackingEvent(normalized, req.app.get("io"));
  res.status(outcome.duplicate ? 200 : 201).json({
    success: true,
    data: {
      duplicate: outcome.duplicate,
      event: outcome.event,
      shipment: outcome.shipment || undefined
    }
  });
}));

router.get("/:trackingId", requireAuth, asyncHandler(async (req, res) => {
  const shipment = await Shipment.findOne({ trackingId: req.params.trackingId }).populate([
    { path: "customerId", select: "customerCode name" },
    { path: "supplierId", select: "supplierCode name" },
    { path: "originWarehouseId", select: "warehouseCode name address location" },
    { path: "destinationWarehouseId", select: "warehouseCode name address location" }
  ]);
  if (!shipment) throw new ApiError(404, "Shipment not found", "SHIPMENT_NOT_FOUND");
  assertShipmentAccess(req.user, shipment);
  const events = await ShipmentEvent.find({ shipmentId: shipment._id }).sort({ eventTimestamp: 1 });
  res.json({ success: true, data: { shipment, events } });
}));

export default router;
