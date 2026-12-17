import { Router } from "express";
import mongoose from "mongoose";
import Shipment from "../models/Shipment.js";
import ShipmentEvent from "../models/ShipmentEvent.js";
import Supplier from "../models/Supplier.js";
import Warehouse from "../models/Warehouse.js";
import User from "../models/User.js";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { createShipment, getShipmentById, getShipmentByTrackingId } from "../services/shipmentService.js";
import { assertShipmentAccess, shipmentQueryForUser } from "../services/permissions.js";
import { createShipmentSchema } from "../validators/tracking.js";
import { ApiError } from "../utils/ApiError.js";

const router = Router();
const populateFields = [
  { path: "customerId", select: "customerCode name email deliveryAddress" },
  { path: "supplierId", select: "supplierCode name" },
  { path: "originWarehouseId", select: "warehouseCode name address location" },
  { path: "destinationWarehouseId", select: "warehouseCode name address location" },
  { path: "assignedDriver", select: "fullName email" }
];

router.use(requireAuth);

router.get("/", asyncHandler(async (req, res) => {
  const page = Math.max(1, Number.parseInt(req.query.page, 10) || 1);
  const limit = Math.min(100, Math.max(1, Number.parseInt(req.query.limit, 10) || 10));
  const query = { ...shipmentQueryForUser(req.user) };
  const sortFields = new Set(["updatedAt", "trackingId", "expectedDeliveryAt", "currentStatus"]);
  const sortField = sortFields.has(req.query.sortBy) ? req.query.sortBy : "updatedAt";
  const sortDirection = req.query.sortOrder === "asc" ? 1 : -1;
  if (req.query.status) query.currentStatus = req.query.status;
  if (req.query.supplierId && mongoose.isValidObjectId(req.query.supplierId)) query.supplierId = req.query.supplierId;
  if (req.query.destinationWarehouseId && mongoose.isValidObjectId(req.query.destinationWarehouseId)) {
    query.destinationWarehouseId = req.query.destinationWarehouseId;
  }
  if (req.query.search) {
    const escaped = String(req.query.search).trim().replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    query.$or = [
      { trackingId: new RegExp(escaped, "i") },
      { productName: new RegExp(escaped, "i") },
      { orderReference: new RegExp(escaped, "i") }
    ];
  }

  const [shipments, total] = await Promise.all([
    Shipment.find(query)
      .sort({ [sortField]: sortDirection })
      .skip((page - 1) * limit)
      .limit(limit)
      .populate(populateFields),
    Shipment.countDocuments(query)
  ]);
  res.json({ success: true, data: { shipments, page, limit, total, pages: Math.ceil(total / limit) } });
}));

router.post("/", requireRoles("ADMIN", "LOGISTICS_MANAGER"), asyncHandler(async (req, res) => {
  const input = createShipmentSchema.parse(req.body);
  for (const [label, id] of [
    ["Supplier", input.supplierId],
    ["Origin warehouse", input.originWarehouseId],
    ["Destination warehouse", input.destinationWarehouseId]
  ]) {
    if (!mongoose.isValidObjectId(id)) throw new ApiError(400, `${label} id is invalid`, "INVALID_REFERENCE");
  }

  const [supplier, origin, destination, driver] = await Promise.all([
    Supplier.exists({ _id: input.supplierId }),
    Warehouse.exists({ _id: input.originWarehouseId }),
    Warehouse.exists({ _id: input.destinationWarehouseId }),
    input.assignedDriver ? User.exists({ _id: input.assignedDriver, role: "DRIVER", isActive: true }) : null
  ]);
  if (!supplier || !origin || !destination) {
    throw new ApiError(400, "Select a valid supplier, origin and destination", "INVALID_REFERENCE");
  }
  if (input.assignedDriver && !driver) throw new ApiError(400, "Selected driver is unavailable", "INVALID_DRIVER");

  const shipmentInput = {
    ...input,
    route: input.route.map(({ latitude, longitude }) => ({
      type: "Point",
      coordinates: [longitude, latitude]
    })),
    currentLocation: {
      type: "Point",
      coordinates: [input.route[0].longitude, input.route[0].latitude]
    },
    lastLocationUpdate: new Date(),
    assignedDriver: input.assignedDriver || null,
    expectedDeliveryAt: new Date(input.expectedDeliveryAt)
  };
  const shipment = await createShipment(shipmentInput, req.app.get("io"), req.user._id);
  res.status(201).json({ success: true, data: { shipment } });
}));

router.get("/tracking/:trackingId", asyncHandler(async (req, res) => {
  const shipment = await getShipmentByTrackingId(req.params.trackingId, req.user, assertShipmentAccess);
  res.json({ success: true, data: { shipment } });
}));

router.get("/:id/events", asyncHandler(async (req, res) => {
  const shipment = await getShipmentById(req.params.id, req.user, assertShipmentAccess);
  const events = await ShipmentEvent.find({ shipmentId: shipment._id }).sort({ eventTimestamp: 1 });
  res.json({ success: true, data: { events } });
}));

router.get("/:id", asyncHandler(async (req, res) => {
  const shipment = await getShipmentById(req.params.id, req.user, assertShipmentAccess);
  res.json({ success: true, data: { shipment } });
}));

router.patch("/:id", requireRoles("ADMIN", "LOGISTICS_MANAGER"), asyncHandler(async (req, res) => {
  const schema = createShipmentSchema.partial().pick({ assignedDriver: true, assignedVehicle: true, expectedDeliveryAt: true });
  const input = schema.parse(req.body);
  const shipment = await Shipment.findById(req.params.id);
  if (!shipment) throw new ApiError(404, "Shipment not found", "SHIPMENT_NOT_FOUND");
  if (input.assignedDriver) {
    const driver = await User.exists({ _id: input.assignedDriver, role: "DRIVER", isActive: true });
    if (!driver) throw new ApiError(400, "Selected driver is unavailable", "INVALID_DRIVER");
  }
  Object.assign(shipment, input);
  if (input.assignedDriver === "") shipment.assignedDriver = null;
  if (input.expectedDeliveryAt) shipment.expectedDeliveryAt = new Date(input.expectedDeliveryAt);
  await shipment.save();
  await shipment.populate(populateFields);
  req.app.get("io").to("operations").emit("shipment.updated", { shipment });
  res.json({ success: true, data: { shipment } });
}));

export default router;
