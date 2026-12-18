import mongoose from "mongoose";

const geoPointSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["Point"], required: true },
    coordinates: {
      type: [Number],
      required: true,
      validate: (value) => value.length === 2
    }
  },
  { _id: false }
);

const customerSchema = new mongoose.Schema(
  {
    customerCode: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, lowercase: true, trim: true, default: "" },
    contactInformation: { type: String, trim: true, default: "" },
    deliveryAddress: { type: String, trim: true, default: "" },
    location: { type: geoPointSchema, default: undefined }
  },
  { timestamps: true }
);

customerSchema.index({ location: "2dsphere" });

export default mongoose.model("Customer", customerSchema);
