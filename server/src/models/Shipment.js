import mongoose from "mongoose";

const geoPointSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["Point"], default: "Point" },
    coordinates: { type: [Number], required: true, validate: (value) => value.length === 2 }
  },
  { _id: false }
);

const shipmentSchema = new mongoose.Schema(
  {
    trackingId: { type: String, required: true, unique: true, index: true },
    orderReference: { type: String, required: true, trim: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: "Customer", required: true },
    supplierId: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier", required: true },
    originWarehouseId: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", required: true },
    destinationWarehouseId: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", required: true },
    productName: { type: String, required: true, trim: true },
    productCategory: { type: String, required: true, trim: true, default: "Paper" },
    quantity: { type: Number, required: true, min: 1 },
    assignedVehicle: { type: String, trim: true, default: "" },
    assignedDriver: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    currentStatus: {
      type: String,
      enum: ["CREATED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED"],
      default: "CREATED",
      index: true
    },
    trackingHealth: { type: String, enum: ["FRESH", "STALE"], default: "FRESH", index: true },
    currentLocation: { type: geoPointSchema, default: null },
    route: { type: [geoPointSchema], default: [] },
    routeIndex: { type: Number, default: 0, min: 0 },
    expectedDeliveryAt: { type: Date, required: true, index: true },
    actualDeliveryAt: { type: Date, default: null },
    lastLocationUpdate: { type: Date, default: null, index: true },
    trackingSource: { type: String, enum: ["SIMULATOR", "MANUAL", "CARRIER"], default: "SIMULATOR" },
    simulationBehavior: {
      type: String,
      enum: ["NORMAL", "DELAY_PRONE", "REPORTING_OUTAGE"],
      default: "NORMAL"
    },
    simulationSessionId: { type: String, default: null },
    isDemo: { type: Boolean, default: true, index: true }
  },
  { timestamps: true }
);

shipmentSchema.index({ currentStatus: 1, expectedDeliveryAt: 1 });
shipmentSchema.index({ supplierId: 1, destinationWarehouseId: 1, lastLocationUpdate: -1 });
shipmentSchema.index({ currentLocation: "2dsphere" });
shipmentSchema.index({ trackingId: "text", productName: "text", orderReference: "text" });

export default mongoose.model("Shipment", shipmentSchema);
