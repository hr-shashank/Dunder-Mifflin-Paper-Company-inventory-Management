import mongoose from "mongoose";
import Shipment from "../models/Shipment.js";
import ShipmentEvent from "../models/ShipmentEvent.js";
import { ApiError } from "../utils/ApiError.js";

const populateFields = [
  { path: "customerId", select: "customerCode name email deliveryAddress" },
  { path: "supplierId", select: "supplierCode name" },
  { path: "originWarehouseId", select: "warehouseCode name address location" },
  { path: "destinationWarehouseId", select: "warehouseCode name address location" },
  { path: "assignedDriver", select: "fullName email" }
];

export async function createShipment(input, io, actorId) {
  const session = await mongoose.startSession();
  let created;
  try {
    await session.withTransaction(async () => {
      const trackingId = `DM-SHP-${new Date().getUTCFullYear()}-${new mongoose.Types.ObjectId().toString().toUpperCase()}`;
      const shipment = new Shipment({ ...input, trackingId, currentStatus: "CREATED" });
      await shipment.save({ session });
      const event = new ShipmentEvent({
        eventId: `CREATE-${shipment._id}`,
        shipmentId: shipment._id,
        eventType: "SHIPMENT_CREATED",
        newStatus: "CREATED",
        eventTimestamp: new Date(),
        eventDescription: `Shipment created by ${actorId}`,
        eventSource: "USER",
        metadata: { actorId: String(actorId) }
      });
      await event.save({ session });
      created = await Shipment.findById(shipment._id).session(session).populate(populateFields);
    });
  } finally {
    await session.endSession();
  }
  io?.to("operations").emit("shipment.created", created);
  if (created.customerId?._id) io?.to(`customer:${created.customerId._id}`).emit("shipment.created", created);
  if (created.assignedDriver?._id) io?.to(`user:${created.assignedDriver._id}`).emit("shipment.created", created);
  return created;
}

export async function getShipmentByTrackingId(trackingId, user, accessCheck) {
  const shipment = await Shipment.findOne({ trackingId }).populate(populateFields);
  if (!shipment) throw new ApiError(404, "Shipment not found", "SHIPMENT_NOT_FOUND");
  accessCheck(user, shipment);
  return shipment;
}

export async function getShipmentById(id, user, accessCheck) {
  if (!mongoose.isValidObjectId(id)) throw new ApiError(404, "Shipment not found", "SHIPMENT_NOT_FOUND");
  const shipment = await Shipment.findById(id).populate(populateFields);
  if (!shipment) throw new ApiError(404, "Shipment not found", "SHIPMENT_NOT_FOUND");
  accessCheck(user, shipment);
  return shipment;
}

