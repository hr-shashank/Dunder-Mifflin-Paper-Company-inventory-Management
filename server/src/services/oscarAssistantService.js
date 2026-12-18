import Shipment from "../models/Shipment.js";
import Supplier from "../models/Supplier.js";
import { createInventoryReply, getInventoryForecast } from "./inventoryAssistantService.js";
import { getOrCreateUrgentDemoScenario, createRecoveryPlan } from "./recoveryPlanner.js";
import { getShipmentRiskRadar } from "./riskEngine.js";
import { getSupplierScorecards } from "./supplierScorecardService.js";
import { getShipmentRouteOptimization } from "./routeOptimizationService.js";
import { shipmentQueryForUser } from "./permissions.js";
import { classifyAssistantQuestion, getRouteObjective } from "./assistantQuestionService.js";

const activeStatuses = ["CREATED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"];

async function answerSupplierQuestion(message) {
  const [scorecards, suppliers] = await Promise.all([
    getSupplierScorecards(),
    Supplier.find({ operationalStatus: "ACTIVE" }).select("_id supplierCode name").lean()
  ]);
  const supplierById = new Map(suppliers.map((supplier) => [supplier._id.toString(), supplier]));
  const rankedScorecards = scorecards
    .map((scorecard) => ({
      ...scorecard,
      ...(supplierById.get(scorecard.supplierId) || {})
    }))
    .sort((left, right) => (
      (right.reliabilityScore ?? -1) - (left.reliabilityScore ?? -1)
        || right.onTimeSampleCount - left.onTimeSampleCount
        || (left.name || "").localeCompare(right.name || "")
    ));
  const asksAboutLateDeliveries = /\b(late|delay)\b/i.test(message);
  const lateSuppliers = rankedScorecards
    .filter((supplier) => supplier.lateDeliveryCount > 0)
    .sort((left, right) => right.lateDeliveryCount - left.lateDeliveryCount
      || (right.averageLateHours || 0) - (left.averageLateHours || 0));
  const displayedScorecards = asksAboutLateDeliveries
    ? lateSuppliers.slice(0, 5)
    : rankedScorecards.filter((supplier) => supplier.reliabilityScore !== null).slice(0, 5);
  const fallbackScorecards = displayedScorecards.length
    ? displayedScorecards
    : rankedScorecards.slice(0, 5);
  const bestSupplier = rankedScorecards.find((supplier) => supplier.reliabilityScore !== null);
  const reply = asksAboutLateDeliveries
    ? lateSuppliers.length
      ? `${lateSuppliers.length} suppliers have recorded late deliveries. The scorecard below is based on completed shipments with recorded delivery times.`
      : "No late completed deliveries with recorded delivery times were found. Suppliers without enough delivery history remain unrated."
    : bestSupplier
      ? `${bestSupplier.name} has the highest observed on-time rate at ${bestSupplier.reliabilityScore}% across ${bestSupplier.onTimeSampleCount} completed deliveries with recorded delivery times.${bestSupplier.reliabilitySampleStatus === "LIMITED_HISTORY" ? " This is a limited sample; treat it as directional, not a confident ranking." : " This is historical performance, not a guarantee."}`
      : "There is not enough recorded delivery history to rate suppliers yet.";

  return { reply, items: [], recommendations: [], supplierScorecards: fallbackScorecards };
}

async function answerRouteQuestion(message, user) {
  if (!["ADMIN", "LOGISTICS_MANAGER"].includes(user.role)) {
    return {
      reply: "Route comparisons are available to administrators and logistics managers. Open Live Map to review the saved shipment route.",
      items: [],
      recommendations: []
    };
  }

  const trackingId = message.match(/\bDM-SHP-\d{4}-\d{4}\b/i)?.[0].toUpperCase();
  const activeQuery = {
    ...shipmentQueryForUser(user),
    currentStatus: { $in: ["PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"] }
  };
  const shipmentQuery = trackingId
    ? Shipment.findOne({ ...activeQuery, trackingId })
    : Shipment.findOne(activeQuery).sort({ expectedDeliveryAt: 1 });
  const shipment = await shipmentQuery.select("_id trackingId").lean();
  if (!shipment) {
    return {
      reply: trackingId
        ? `I couldn’t find an active shipment with tracking ID ${trackingId}.`
        : "There are no active shipments available for a route preview.",
      items: [],
      recommendations: []
    };
  }

  const objective = getRouteObjective(message);
  const optimization = await getShipmentRouteOptimization(shipment._id, objective);
  const recommendedOption = optimization.options.find(
    (option) => option.optionId === optimization.recommendedOptionId
  );
  const routeRecommendation = {
    trackingId: optimization.trackingId,
    objective: optimization.objective,
    routeSource: optimization.routeSource,
    recommendationBasis: optimization.recommendationBasis,
    disclaimer: optimization.disclaimer,
    costMethod: optimization.costMethod,
    recommendedOption: recommendedOption && {
      label: recommendedOption.label,
      distanceKm: recommendedOption.distanceKm,
      travelTimeHours: recommendedOption.travelTimeHours,
      estimatedCost: recommendedOption.estimatedCost
    },
    options: optimization.options.slice(0, 4).map((option) => ({
      label: option.label,
      kind: option.kind,
      distanceKm: option.distanceKm,
      travelTimeHours: option.travelTimeHours,
      estimatedCost: option.estimatedCost
    }))
  };
  const reply = recommendedOption
    ? `${optimization.trackingId}: the ${objective.toLowerCase().replaceAll("_", " ")} preview is ${recommendedOption.label}, about ${recommendedOption.distanceKm} km${recommendedOption.travelTimeHours === null ? "" : ` and ${recommendedOption.travelTimeHours} hours`}. The shipment route and ETA are unchanged.`
    : `${optimization.trackingId}: ${optimization.recommendationBasis}`;

  return { reply, items: [], recommendations: [], routeRecommendation };
}

async function answerStatusQuestion() {
  const now = new Date();
  const [grouped, delayed, stale] = await Promise.all([
    Shipment.aggregate([
      { $group: { _id: "$currentStatus", count: { $sum: 1 } } }
    ]),
    Shipment.countDocuments({ currentStatus: { $ne: "DELIVERED" }, expectedDeliveryAt: { $lt: now } }),
    Shipment.countDocuments({ currentStatus: { $ne: "DELIVERED" }, trackingHealth: "STALE" })
  ]);
  const counts = Object.fromEntries(grouped.map(({ _id, count }) => [_id, count]));
  const active = activeStatuses.reduce((total, status) => total + (counts[status] || 0), 0);
  return {
    reply: `Shipment status: ${active} active, ${counts.IN_TRANSIT || 0} in transit, ${delayed} overdue, ${stale} with stale tracking, and ${counts.DELIVERED || 0} delivered.`,
    items: [],
    recommendations: []
  };
}

async function answerRiskQuestion() {
  const radar = await getShipmentRiskRadar();
  const highRisk = radar.alerts
    .filter((alert) => alert.riskLevel === "CRITICAL" || alert.riskLevel === "HIGH")
    .slice(0, 5);
  const details = highRisk.map((alert) => (
    `${alert.trackingId} (${alert.riskLevel}, ${alert.riskScore}/100): ${alert.reasons.map(({ evidence }) => evidence).join(" ")}`
  ));
  return {
    reply: details.length
      ? `Highest shipment risks from ${radar.summary.activeShipments} active shipments: ${details.join(" ")}`
      : `The risk radar checked ${radar.summary.activeShipments} active shipments and found no high or critical alerts.`,
    items: [],
    recommendations: []
  };
}

export async function answerOscarQuestion(message, user, io) {
  const intent = classifyAssistantQuestion(message);
  if (intent === "SUPPLIERS") return answerSupplierQuestion(message);
  if (intent === "ROUTES") return answerRouteQuestion(message, user);
  if (intent === "STATUS") return answerStatusQuestion();
  if (intent === "RISK") return answerRiskQuestion();

  if (intent === "RECOVERY") {
    const [radar, scenario] = await Promise.all([
      getShipmentRiskRadar(),
      getOrCreateUrgentDemoScenario(user._id)
    ]);
    const plan = await createRecoveryPlan(scenario._id, user._id, io);
    const topRisk = radar.alerts.find((alert) => alert.riskLevel === "CRITICAL" || alert.riskLevel === "HIGH") || null;
    const riskSummary = topRisk
      ? `Highest live shipment risk: ${topRisk.trackingId} (${topRisk.riskLevel}, score ${topRisk.riskScore}/100). ${topRisk.reasons.map(({ evidence }) => evidence).join(" ")}`
      : `The live risk radar checked ${radar.summary.activeShipments} active shipments and found no high or critical alert.`;
    return {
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
    };
  }

  const items = await getInventoryForecast();
  return createInventoryReply(message, items);
}
