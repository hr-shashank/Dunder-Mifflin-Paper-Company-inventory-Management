import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import AuditLog from "../models/AuditLog.js";
import RecoveryPlan from "../models/RecoveryPlan.js";
import {
  approveRecoveryPlan,
  createRecoveryPlan,
  executeApprovedRecovery,
  getRecoveryAuditHistory
} from "../services/recoveryPlanner.js";
import { ApiError } from "../utils/ApiError.js";

const router = Router();
const createPlanSchema = z.object({ simulationId: z.string().min(1) });
const approvePlanSchema = z.object({ strategyId: z.string().min(1) });
router.use(requireAuth, requireRoles("ADMIN", "LOGISTICS_MANAGER", "WAREHOUSE_MANAGER"));

router.post("/plans", asyncHandler(async (req, res) => {
  const { simulationId } = createPlanSchema.parse(req.body || {});
  if (!mongoose.isValidObjectId(simulationId)) throw new ApiError(400, "A valid scenario ID is required", "INVALID_SCENARIO_ID");
  const plan = await createRecoveryPlan(simulationId, req.user._id, req.app.get("io"));
  res.status(201).json({ success: true, data: { plan } });
}));

router.get("/plans", asyncHandler(async (req, res) => {
  const filter = {};
  if (req.query.status) {
    filter.status = z.enum(["PENDING_APPROVAL", "APPROVED", "EXECUTED", "REJECTED"]).parse(req.query.status);
  }
  if (req.query.simulationId) {
    if (!mongoose.isValidObjectId(req.query.simulationId)) throw new ApiError(400, "A valid scenario ID is required", "INVALID_SCENARIO_ID");
    filter.simulationId = req.query.simulationId;
  }
  const plans = await RecoveryPlan.find(filter).sort({ requestedAt: -1 }).limit(100).lean();
  res.json({ success: true, data: { plans } });
}));

router.post("/plans/:id/approve", requireRoles("ADMIN"), asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, "Recovery plan not found", "PLAN_NOT_FOUND");
  const { strategyId } = approvePlanSchema.parse(req.body || {});
  const plan = await approveRecoveryPlan(req.params.id, strategyId, req.user._id, req.app.get("io"));
  res.json({ success: true, data: { plan } });
}));

router.post("/plans/:id/execute", requireRoles("ADMIN"), asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, "Recovery plan not found", "PLAN_NOT_FOUND");
  const result = await executeApprovedRecovery(req.params.id, req.user._id, req.app.get("io"));
  res.json({ success: true, data: result });
}));

router.get("/scenarios/:simulationId/audit", requireRoles("ADMIN", "LOGISTICS_MANAGER"), asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.simulationId)) throw new ApiError(404, "Demo scenario not found", "SCENARIO_NOT_FOUND");
  const logs = await getRecoveryAuditHistory(req.params.simulationId);
  res.json({ success: true, data: { logs } });
}));

router.get("/audit", requireRoles("ADMIN", "LOGISTICS_MANAGER"), asyncHandler(async (req, res) => {
  const logs = await AuditLog.find({
    $or: [
      { entityType: "RecoveryPlan" },
      { entityType: "Simulation", "details.isDemo": true }
    ]
  }).sort({ createdAt: -1 }).limit(100).lean();
  res.json({ success: true, data: { logs } });
}));

export default router;
