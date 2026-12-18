import mongoose from "mongoose";

const whatsappLogSchema = new mongoose.Schema(
  {
    direction: { type: String, enum: ["INBOUND", "OUTBOUND"], required: true, index: true },
    phoneNumber: { type: String, required: true },
    message: { type: String, required: true, maxlength: 4096 },
    status: { type: String, enum: ["RECEIVED", "SENT", "FAILED"], required: true },
    alertKey: { type: String, default: null },
    whatsappMessageId: { type: String, default: undefined },
    error: { type: String, default: null, maxlength: 500 }
  },
  { timestamps: true }
);

whatsappLogSchema.index({ whatsappMessageId: 1 }, { unique: true, sparse: true });
whatsappLogSchema.index({ createdAt: -1 }, { expireAfterSeconds: 90 * 24 * 60 * 60 });
whatsappLogSchema.index({ alertKey: 1, direction: 1, createdAt: -1 });

export default mongoose.model("WhatsAppLog", whatsappLogSchema);
