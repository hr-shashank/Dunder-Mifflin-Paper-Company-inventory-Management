import mongoose from "mongoose";

const pointSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["Point"], default: "Point" },
    coordinates: {
      type: [Number],
      validate: {
        validator: (value) => value.length === 2,
        message: "Coordinates must be [longitude, latitude]"
      }
    }
  },
  { _id: false }
);

const supplierSchema = new mongoose.Schema(
  {
    supplierCode: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    contactInformation: { type: String, trim: true, default: "" },
    address: { type: String, trim: true, default: "" },
    location: { type: pointSchema, required: true },
    operationalStatus: { type: String, enum: ["ACTIVE", "INACTIVE"], default: "ACTIVE" }
  },
  { timestamps: true }
);

supplierSchema.index({ location: "2dsphere" });

export default mongoose.model("Supplier", supplierSchema);
