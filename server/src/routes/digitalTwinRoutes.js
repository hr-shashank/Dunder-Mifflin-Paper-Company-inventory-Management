import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import Simulation from "../models/Simulation.js";
import { applyTwinDisruption, getOrCreateUrgentDemoScenario } from "../services/recoveryPlanner.js";
import { ApiError } from "../utils/ApiError.js";

const router = Router();
router.use(requireAuth, requireRoles("ADMIN", "LOGISTICS_MANAGER", "WAREHOUSE_MANAGER"));
const disruptionSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("SUPPLIER_FAILURE") }),
  z.object({ type: z.literal("SUPPLIER_DELAY"), delayHours: z.number().int().min(1).max(240) }),
  z.object({ type: z.literal("MISSING_SHIPMENT") }),
  z.object({
    type: z.literal("WAREHOUSE_SHORTAGE"),
    warehouseCode: z.string().trim().min(1).max(30),
    quantityBoxes: z.number().int().min(1).max(1000)
  }),
  z.object({ type: z.literal("VEHICLE_BREAKDOWN"), delayHours: z.number().int().min(1).max(168) }),
  z.object({ type: z.literal("DEMAND_SURGE"), increasePercent: z.number().int().min(1).max(500) }),
  z.object({ type: z.literal("ROAD_CLOSURE"), roadFactor: z.number().min(1.25).max(5) })
]);

router.post("/urgent-order", asyncHandler(async (req, res) => {
  const scenario = await getOrCreateUrgentDemoScenario(req.user._id);
  res.status(200).json({ success: true, data: { scenario } });
}));

router.get("/scenarios/:id", asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, "Demo scenario not found", "SCENARIO_NOT_FOUND");
  const scenario = await Simulation.findOne({ _id: req.params.id, isDemo: true }).lean();
  if (!scenario) throw new ApiError(404, "Demo scenario not found", "SCENARIO_NOT_FOUND");
  res.json({ success: true, data: { scenario } });
}));

router.post("/scenarios/:id/disruptions", requireRoles("ADMIN", "LOGISTICS_MANAGER"), asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, "Demo scenario not found", "SCENARIO_NOT_FOUND");
  const disruption = disruptionSchema.parse(req.body || {});
  const scenario = await applyTwinDisruption(req.params.id, disruption, req.user._id, req.app.get("io"));
  res.json({ success: true, data: { scenario } });
}));

export default router;
