import mongoose from "mongoose";

const customerSchema = new mongoose.Schema(
  {
    customerCode: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    email: { type: String, lowercase: true, trim: true, default: "" },
    contactInformation: { type: String, trim: true, default: "" },
    deliveryAddress: { type: String, trim: true, default: "" },
    location: {
      type: { type: String, enum: ["Point"], default: "Point" },
      coordinates: { type: [Number], validate: (value) => value.length === 2 }
    }
  },
  { timestamps: true }
);

customerSchema.index({ location: "2dsphere" });

export default mongoose.model("Customer", customerSchema);
