import { Router } from "express";
import mongoose from "mongoose";
import { z } from "zod";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { getShipmentRouteOptimization } from "../services/routeOptimizationService.js";
import { ApiError } from "../utils/ApiError.js";

const router = Router();
const objectiveSchema = z.enum(["FASTEST", "LOWEST_COST", "BALANCED"]);
router.use(requireAuth, requireRoles("ADMIN", "LOGISTICS_MANAGER"));

router.get("/shipments/:id/optimize", asyncHandler(async (req, res) => {
  if (!mongoose.isValidObjectId(req.params.id)) throw new ApiError(404, "Shipment not found", "SHIPMENT_NOT_FOUND");
  const objective = objectiveSchema.parse(req.query.objective || "BALANCED");
  const optimization = await getShipmentRouteOptimization(req.params.id, objective);
  res.json({ success: true, data: { optimization } });
}));

export default router;
