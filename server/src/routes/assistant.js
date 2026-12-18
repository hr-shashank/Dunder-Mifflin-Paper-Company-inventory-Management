import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { getInventoryForecast, summarizeInventory } from "../services/inventoryAssistantService.js";
import { answerOscarQuestion } from "../services/oscarAssistantService.js";

const router = Router();
const chatSchema = z.object({
  message: z.string().trim().min(1).max(500)
});

router.use(requireAuth, requireRoles("ADMIN", "LOGISTICS_MANAGER", "WAREHOUSE_MANAGER"));

router.get("/insights", asyncHandler(async (_req, res) => {
  const items = await getInventoryForecast();
  res.json({
    success: true,
    data: {
      summary: summarizeInventory(items),
      items,
      actionableCount: items.filter((item) => item.status !== "HEALTHY").length
    }
  });
}));

router.post("/chat", asyncHandler(async (req, res) => {
  const { message } = chatSchema.parse(req.body);
  res.json({ success: true, data: await answerOscarQuestion(message, req.user, req.app.get("io")) });
}));

export default router;
