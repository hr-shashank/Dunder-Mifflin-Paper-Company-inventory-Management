import mongoose from "mongoose";

const userSchema = new mongoose.Schema(
  {
    fullName: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: {
      type: String,
      enum: ["ADMIN", "LOGISTICS_MANAGER", "WAREHOUSE_MANAGER", "DRIVER", "CUSTOMER"],
      default: "CUSTOMER",
      required: true
    },
    isActive: { type: Boolean, default: true },
    customerId: { type: mongoose.Schema.Types.ObjectId, ref: "Customer" }
  },
  { timestamps: true }
);

export default mongoose.model("User", userSchema);
