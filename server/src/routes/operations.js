import { Router } from "express";
import mongoose from "mongoose";
import Supplier from "../models/Supplier.js";
import Warehouse from "../models/Warehouse.js";
import Customer from "../models/Customer.js";
import User from "../models/User.js";
import Shipment from "../models/Shipment.js";
import ShipmentEvent from "../models/ShipmentEvent.js";
import Notification from "../models/Notification.js";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { shipmentQueryForUser } from "../services/permissions.js";
import { getSupplierScorecards } from "../services/supplierScorecardService.js";
import { ApiError } from "../utils/ApiError.js";

const router = Router();
router.use(requireAuth);

router.get("/suppliers", asyncHandler(async (_req, res) => {
  const suppliers = await Supplier.find({ operationalStatus: "ACTIVE" }).sort({ name: 1 });
  res.json({ success: true, data: { suppliers } });
}));

router.get("/suppliers/scorecard", requireRoles("ADMIN", "LOGISTICS_MANAGER", "WAREHOUSE_MANAGER"), asyncHandler(async (_req, res) => {
  const scorecards = await getSupplierScorecards();
  res.json({ success: true, data: { scorecards } });
}));

router.get("/suppliers/:id", asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, "Supplier not found", "SUPPLIER_NOT_FOUND");
  const supplier = await Supplier.findById(req.params.id);
  if (!supplier) throw new ApiError(404, "Supplier not found", "SUPPLIER_NOT_FOUND");
  res.json({ success: true, data: { supplier } });
}));

router.get("/warehouses", asyncHandler(async (_req, res) => {
  const warehouses = await Warehouse.find({ operationalStatus: "ACTIVE" }).sort({ name: 1 });
  res.json({ success: true, data: { warehouses } });
}));

router.get("/customers", asyncHandler(async (req, res) => {
  if (!["ADMIN", "LOGISTICS_MANAGER", "WAREHOUSE_MANAGER"].includes(req.user.role)) {
    throw new ApiError(403, "You cannot view customer records", "FORBIDDEN");
  }
  const customers = await Customer.find().sort({ name: 1 });
  res.json({ success: true, data: { customers } });
}));

router.get("/drivers", asyncHandler(async (req, res) => {
  if (!["ADMIN", "LOGISTICS_MANAGER"].includes(req.user.role)) {
    throw new ApiError(403, "You cannot view driver assignments", "FORBIDDEN");
  }
  const drivers = await User.find({ role: "DRIVER", isActive: true }).select("fullName email").sort({ fullName: 1 });
  res.json({ success: true, data: { drivers } });
}));

router.get("/warehouses/:id", asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, "Warehouse not found", "WAREHOUSE_NOT_FOUND");
  const warehouse = await Warehouse.findById(req.params.id);
  if (!warehouse) throw new ApiError(404, "Warehouse not found", "WAREHOUSE_NOT_FOUND");
  res.json({ success: true, data: { warehouse } });
}));

router.get("/dashboard/summary", asyncHandler(async (req, res) => {
  const query = shipmentQueryForUser(req.user);
  const visibleShipmentIds = await Shipment.distinct("_id", query);
  const now = new Date();
  const [total, grouped, delayed, stale, unreadAlerts] = await Promise.all([
    Shipment.countDocuments(query),
    Shipment.aggregate([
      { $match: query },
      { $group: { _id: "$currentStatus", count: { $sum: 1 } } }
    ]),
    Shipment.countDocuments({ ...query, currentStatus: { $ne: "DELIVERED" }, expectedDeliveryAt: { $lt: now } }),
    Shipment.countDocuments({ ...query, currentStatus: { $ne: "DELIVERED" }, trackingHealth: "STALE" }),
    Notification.countDocuments({
      shipmentId: { $in: visibleShipmentIds },
      isRead: false,
      $or: [{ recipientId: null }, { recipientId: req.user._id }]
    })
  ]);
  const counts = Object.fromEntries(grouped.map(({ _id, count }) => [_id, count]));
  res.json({
    success: true,
    data: {
      total,
      statuses: {
        CREATED: counts.CREATED || 0,
        PICKED_UP: counts.PICKED_UP || 0,
        IN_TRANSIT: counts.IN_TRANSIT || 0,
        OUT_FOR_DELIVERY: counts.OUT_FOR_DELIVERY || 0,
        DELIVERED: counts.DELIVERED || 0
      },
      delayed,
      staleTracking: stale,
      unreadAlerts
    }
  });
}));

async function getVisibleShipmentIds(user) {
  return Shipment.distinct("_id", shipmentQueryForUser(user));
}

router.get("/dashboard/alerts", asyncHandler(async (req, res) => {
  const shipmentIds = await getVisibleShipmentIds(req.user);
  const alerts = await Notification.find({ shipmentId: { $in: shipmentIds }, resolvedAt: null })
    .sort({ createdAt: -1 })
    .limit(100)
    .populate({ path: "shipmentId", select: "trackingId productName currentStatus currentLocation" });
  res.json({ success: true, data: { alerts } });
}));

router.patch("/dashboard/alerts/:id/resolve", asyncHandler(async (req, res) => {
  if (!["ADMIN", "LOGISTICS_MANAGER"].includes(req.user.role)) {
    throw new ApiError(403, "You cannot resolve operational alerts", "FORBIDDEN");
  }
  const shipmentIds = await getVisibleShipmentIds(req.user);
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, shipmentId: { $in: shipmentIds }, resolvedAt: null },
    { $set: { resolvedAt: new Date(), isRead: true } },
    { new: true }
  );
  if (!notification) throw new ApiError(404, "Open alert not found", "ALERT_NOT_FOUND");
  req.app.get("io").to("operations").emit("shipment.alert.resolved", notification);
  res.json({ success: true, data: { notification } });
}));

router.get("/dashboard/recent-events", asyncHandler(async (req, res) => {
  const shipmentIds = await getVisibleShipmentIds(req.user);
  const events = await ShipmentEvent.find({ shipmentId: { $in: shipmentIds } })
    .sort({ eventTimestamp: -1 })
    .limit(12)
    .populate({ path: "shipmentId", select: "trackingId productName" });
  res.json({ success: true, data: { events } });
}));

router.get("/notifications", asyncHandler(async (req, res) => {
  const shipmentIds = await getVisibleShipmentIds(req.user);
  const notifications = await Notification.find({
    shipmentId: { $in: shipmentIds },
    $or: [{ recipientId: null }, { recipientId: req.user._id }]
  }).sort({ createdAt: -1 }).limit(100);
  res.json({ success: true, data: { notifications } });
}));

router.patch("/notifications/:id/read", asyncHandler(async (req, res) => {
  const shipmentIds = await getVisibleShipmentIds(req.user);
  const notification = await Notification.findOneAndUpdate(
    { _id: req.params.id, shipmentId: { $in: shipmentIds }, $or: [{ recipientId: null }, { recipientId: req.user._id }] },
    { $set: { isRead: true } },
    { new: true }
  );
  if (!notification) throw new ApiError(404, "Notification not found", "NOTIFICATION_NOT_FOUND");
  res.json({ success: true, data: { notification } });
}));

export default router;
