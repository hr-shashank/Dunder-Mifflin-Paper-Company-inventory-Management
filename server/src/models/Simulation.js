import mongoose from "mongoose";

const simulationSchema = new mongoose.Schema(
  {
    scenarioKey: { type: String, required: true, unique: true, trim: true },
    name: { type: String, required: true, trim: true },
    scenarioType: {
      type: String,
      enum: ["SUPPLIER_DELAY", "SUPPLIER_FAILURE", "MISSING_SHIPMENT", "WAREHOUSE_SHORTAGE", "VEHICLE_BREAKDOWN", "DEMAND_SURGE", "ROAD_CLOSURE"],
      required: true
    },
    status: { type: String, enum: ["DISRUPTED", "RECOVERED"], default: "DISRUPTED", index: true },
    isDemo: { type: Boolean, default: true, immutable: true, index: true },
    workflowVersion: { type: Number, default: 0, min: 0 },
    scenarioData: { type: mongoose.Schema.Types.Mixed, required: true },
    currentState: { type: mongoose.Schema.Types.Mixed, required: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null }
  },
  { timestamps: true }
);

simulationSchema.index({ isDemo: 1, scenarioType: 1, status: 1 });

export default mongoose.model("Simulation", simulationSchema);
