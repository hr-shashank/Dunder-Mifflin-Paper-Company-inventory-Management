import mongoose from "mongoose";

const inventoryItemSchema = new mongoose.Schema(
  {
    itemCode: { type: String, required: true, unique: true, trim: true },
    productName: { type: String, required: true, trim: true },
    warehouseId: { type: mongoose.Schema.Types.ObjectId, ref: "Warehouse", required: true, index: true },
    supplierId: { type: mongoose.Schema.Types.ObjectId, ref: "Supplier", required: true },
    unit: { type: String, required: true, trim: true, default: "reams" },
    quantityOnHand: { type: Number, required: true, min: 0 },
    averageDailyDemand: { type: Number, required: true, min: 0.01 },
    supplierLeadTimeDays: { type: Number, required: true, min: 1 },
    safetyStock: { type: Number, required: true, min: 0 }
  },
  { timestamps: true }
);

inventoryItemSchema.index({ warehouseId: 1, productName: 1 });

export default mongoose.model("InventoryItem", inventoryItemSchema);
