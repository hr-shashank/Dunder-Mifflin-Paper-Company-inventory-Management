import mongoose from "mongoose";

const eventSchema = new mongoose.Schema(
  {
    eventId: { type: String, required: true, unique: true, trim: true },
    shipmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Shipment", required: true, index: true },
    eventType: {
      type: String,
      enum: ["SHIPMENT_CREATED", "STATUS_UPDATE", "LOCATION_UPDATE", "DELIVERY_CONFIRMED", "DRIVER_NOTE"],
      required: true
    },
    previousStatus: { type: String, default: null },
    newStatus: { type: String, default: null },
    location: { type: { type: String, enum: ["Point"] }, coordinates: [Number] },
    eventTimestamp: { type: Date, required: true, index: true },
    eventDescription: { type: String, required: true, trim: true, maxlength: 500 },
    eventSource: { type: String, enum: ["SIMULATOR", "USER", "SYSTEM", "CARRIER"], required: true },
    metadata: { type: mongoose.Schema.Types.Mixed, default: {} }
  },
  { timestamps: { createdAt: true, updatedAt: false } }
);

eventSchema.index({ shipmentId: 1, eventTimestamp: 1 });

export default mongoose.model("ShipmentEvent", eventSchema);
