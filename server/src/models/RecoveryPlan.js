import mongoose from "mongoose";

const recoveryPlanSchema = new mongoose.Schema(
  {
    simulationId: { type: mongoose.Schema.Types.ObjectId, ref: "Simulation", required: true, index: true },
    scenarioRevisionKey: { type: String, required: true, unique: true },
    orderReference: { type: String, required: true, index: true },
    status: {
      type: String,
      enum: ["PENDING_APPROVAL", "APPROVED", "EXECUTED", "REJECTED"],
      default: "PENDING_APPROVAL",
      index: true
    },
    problem: { type: String, required: true },
    evidence: { type: [String], default: [] },
    dataUsed: { type: [String], default: [] },
    strategies: { type: [mongoose.Schema.Types.Mixed], default: [] },
    recommendedStrategyId: { type: String, required: true },
    selectedStrategyId: { type: String, default: null },
    sourceRevision: { type: Number, required: true, min: 0 },
    explanation: { type: mongoose.Schema.Types.Mixed, required: true },
    requestedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    requestedAt: { type: Date, default: Date.now },
    approvedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    approvedAt: { type: Date, default: null },
    executedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
    executedAt: { type: Date, default: null }
  },
  { timestamps: true }
);

recoveryPlanSchema.index({ status: 1, requestedAt: -1 });

export default mongoose.model("RecoveryPlan", recoveryPlanSchema);
