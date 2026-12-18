import { Router } from "express";
import { z } from "zod";
import { requireAuth, requireRoles } from "../middleware/auth.js";
import { asyncHandler } from "../middleware/asyncHandler.js";
import { createInventoryReply, getInventoryForecast, summarizeInventory } from "../services/inventoryAssistantService.js";
import { getOrCreateUrgentDemoScenario, createRecoveryPlan } from "../services/recoveryPlanner.js";
import { getShipmentRiskRadar } from "../services/riskEngine.js";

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
  if (/\b(investigate|recover|recovery|missing shipment|delayed shipment|disruption)\b/i.test(message)) {
    const [radar, scenario] = await Promise.all([
      getShipmentRiskRadar(),
      getOrCreateUrgentDemoScenario(req.user._id)
    ]);
    const plan = await createRecoveryPlan(scenario._id, req.user._id, req.app.get("io"));
    const topRisk = radar.alerts.find((alert) => alert.riskLevel === "CRITICAL" || alert.riskLevel === "HIGH") || null;
    const riskSummary = topRisk
      ? `Highest live shipment risk: ${topRisk.trackingId} (${topRisk.riskLevel}, score ${topRisk.riskScore}/100). ${topRisk.reasons.map(({ evidence }) => evidence).join(" ")}`
      : `The live risk radar checked ${radar.summary.activeShipments} active shipments and found no high or critical alert.`;
    res.json({
      success: true,
      data: {
        reply: `${riskSummary} I also compared recovery options for the isolated urgent 1,000-box demo. The plan is ${plan.status.toLowerCase()} and requires administrator approval; it does not modify operational shipments or inventory.`,
        items: [],
        recommendations: [],
        riskEvidence: topRisk,
        recoveryPlan: {
          planId: plan._id,
          simulationId: scenario._id,
          status: plan.status,
          recommendedStrategyId: plan.recommendedStrategyId,
          strategies: plan.strategies.map(({ strategyId, label, feasible, estimatedDeliveryHours, estimatedCost, currency }) => ({
            strategyId, label, feasible, estimatedDeliveryHours, estimatedCost, currency
          }))
        }
      }
    });
    return;
  }

  const items = await getInventoryForecast();
  res.json({ success: true, data: createInventoryReply(message, items) });
}));

export default router;
