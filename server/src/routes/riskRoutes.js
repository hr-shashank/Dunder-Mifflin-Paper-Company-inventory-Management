import { Router } from "express";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { getShipmentRiskRadar } from "../services/riskEngine.js";

const router = Router();
router.use(requireAuth, requireRoles("ADMIN", "LOGISTICS_MANAGER", "WAREHOUSE_MANAGER"));

router.get("/shipments", asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await getShipmentRiskRadar() });
}));

export default router;
