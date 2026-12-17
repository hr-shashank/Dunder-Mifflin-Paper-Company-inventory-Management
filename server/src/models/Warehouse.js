import mongoose from "mongoose";

const pointSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["Point"], default: "Point" },
    coordinates: { type: [Number], required: true, validate: (value) => value.length === 2 }
  },
  { _id: false }
);

const warehouseSchema = new mongoose.Schema(
  {
    warehouseCode: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    address: { type: String, trim: true, default: "" },
    location: { type: pointSchema, required: true },
    warehouseType: { type: String, enum: ["SUPPLIER", "DISTRIBUTION", "BRANCH"], default: "BRANCH" },
    operationalStatus: { type: String, enum: ["ACTIVE", "INACTIVE"], default: "ACTIVE" }
  },
  { timestamps: true }
);

warehouseSchema.index({ location: "2dsphere" });

export default mongoose.model("Warehouse", warehouseSchema);
