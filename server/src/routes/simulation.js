import { Router } from "express";
import { z } from "zod";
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
const driverScheduleSchema = z.object({
  launchDelayMinutes: z.number().int().min(0).max(1440).default(0),
  driveMinutesBeforeBreak: z.number().int().min(15).max(720).default(30),
  breakDurationMinutes: z.number().int().min(0).max(180).default(15)
});

router.use(requireAuth, requireRoles("ADMIN", "LOGISTICS_MANAGER"));

router.get("/status", (_req, res) => {
  res.json({ success: true, data: getSimulationStatus() });
});

router.post("/start", asyncHandler(async (req, res) => {
  const driverSchedule = driverScheduleSchema.parse(req.body || {});
  res.json({ success: true, data: await startSimulation(driverSchedule) });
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
