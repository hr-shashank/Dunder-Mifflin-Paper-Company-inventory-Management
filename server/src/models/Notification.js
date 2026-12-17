import mongoose from "mongoose";

const notificationSchema = new mongoose.Schema(
  {
    shipmentId: { type: mongoose.Schema.Types.ObjectId, ref: "Shipment", required: true, index: true },
    recipientId: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null, index: true },
    alertType: { type: String, enum: ["DELAYED", "STALE_TRACKING", "DELIVERED", "DISCREPANCY"], required: true },
    severity: { type: String, enum: ["INFO", "WARNING", "CRITICAL"], required: true },
    message: { type: String, required: true, trim: true },
    isRead: { type: Boolean, default: false },
    resolvedAt: { type: Date, default: null },
    deduplicationKey: { type: String, required: true }
  },
  { timestamps: { createdAt: true, updatedAt: true } }
);

notificationSchema.index({ deduplicationKey: 1 }, { unique: true });

export default mongoose.model("Notification", notificationSchema);
