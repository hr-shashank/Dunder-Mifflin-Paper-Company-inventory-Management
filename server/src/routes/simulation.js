import { Router } from "express";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import {
  getSimulationStatus,
  pauseSimulation,
  resetSimulation,
  resumeSimulation,
  startSimulation
} from "../services/simulationService.js";

const router = Router();
router.use(requireAuth, requireRoles("ADMIN", "LOGISTICS_MANAGER"));

router.get("/status", (_req, res) => {
  res.json({ success: true, data: getSimulationStatus() });
});

router.post("/start", asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await startSimulation() });
}));

router.post("/pause", (_req, res) => {
  res.json({ success: true, data: pauseSimulation() });
});

router.post("/resume", asyncHandler(async (_req, res) => {
  res.json({ success: true, data: await resumeSimulation() });
}));

router.post("/reset", asyncHandler(async (req, res) => {
  res.json({ success: true, data: await resetSimulation(req.app.get("io")) });
}));

export default router;
