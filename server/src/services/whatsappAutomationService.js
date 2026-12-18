import cron from "node-cron";
import Shipment from "../models/Shipment.js";
import { env } from "../config/env.js";
import { getInventoryForecast } from "./inventoryAssistantService.js";
import { getShipmentRiskRadar } from "./riskEngine.js";
import {
  getWhatsAppStatus,
  isWhatsAppConfigured,
  sendMessageToMichael
} from "./whatsappService.js";

const activeStatuses = ["CREATED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"];
let activeShipmentAlerts = new Set();
let activeInventoryAlerts = new Set();
let activeRiskAlerts = new Set();

async function sendNewTransitions(current, previous, label) {
  const next = new Set();
  for (const [key, message] of current) {
    if (previous.has(key)) {
      next.add(key);
      continue;
    }
    try {
      await sendMessageToMichael(message, key);
      next.add(key);
    } catch (error) {
      console.error(`WhatsApp ${label} alert could not be sent:`, error);
    }
  }
  return next;
}

async function checkShipmentAlerts() {
  const now = new Date();
  const shipments = await Shipment.find({ currentStatus: { $in: activeStatuses } })
    .select("trackingId currentStatus expectedDeliveryAt trackingHealth lastLocationUpdate createdAt")
    .lean();
  const transitions = new Map();

  for (const shipment of shipments) {
    if (shipment.expectedDeliveryAt < now) {
      transitions.set(
        `shipment-late:${shipment._id}`,
        `Shipment ${shipment.trackingId} is overdue. Action: verify carrier status and review the delivery ETA.`
      );
    }
    const lastUpdate = shipment.lastLocationUpdate || shipment.createdAt;
    const stale = shipment.trackingHealth === "STALE"
      || (lastUpdate && now.getTime() - new Date(lastUpdate).getTime() > env.STALE_AFTER_MINUTES * 60_000);
    if (stale) {
      transitions.set(
        `shipment-stale:${shipment._id}`,
        `Tracking is stale for ${shipment.trackingId}. This is not proof the shipment is missing. Action: check the last GPS report and contact the assigned driver.`
      );
    }
  }
  activeShipmentAlerts = await sendNewTransitions(transitions, activeShipmentAlerts, "shipment");
}

async function checkInventoryAlerts() {
  const inventory = await getInventoryForecast();
  const transitions = new Map();
  for (const item of inventory.filter(({ status }) => status === "CRITICAL")) {
    transitions.set(
      `inventory-critical:${item.itemCode}`,
      `Critical stock alert: ${item.productName} at ${item.warehouse} has about ${item.daysUntilStockout} days of cover. Suggested reorder: ${item.recommendedOrderQuantity} ${item.unit}; verify the count before ordering.`
    );
  }
  activeInventoryAlerts = await sendNewTransitions(transitions, activeInventoryAlerts, "inventory");
}

async function checkRiskAlerts() {
  const radar = await getShipmentRiskRadar();
  const transitions = new Map();
  for (const alert of radar.alerts) {
    if (alert.riskLevel !== "CRITICAL" && alert.riskLevel !== "HIGH") continue;
    const additionalReasons = alert.reasons.filter(({ code }) => !["OVERDUE", "MISSING_GPS"].includes(code));
    if (!additionalReasons.length) continue;
    transitions.set(
      `shipment-risk:${alert.shipmentId}:${alert.riskLevel}`,
      `High shipment risk: ${alert.trackingId} scored ${alert.riskScore}/100. ${additionalReasons.map(({ evidence }) => evidence).join(" ")} Action: review the shipment in the risk radar.`
    );
  }
  activeRiskAlerts = await sendNewTransitions(transitions, activeRiskAlerts, "risk");
}

async function checkOperationalAlerts() {
  if (getWhatsAppStatus().connectionState !== "CONNECTED") return;
  const checks = await Promise.allSettled([
    checkShipmentAlerts(),
    checkInventoryAlerts(),
    checkRiskAlerts()
  ]);
  for (const result of checks) {
    if (result.status === "rejected") console.error("WhatsApp operational monitoring check failed:", result.reason);
  }
}

async function sendDailyBriefing() {
  const now = new Date();
  const [activeShipments, delayedShipments, staleTracking, inventory, radar] = await Promise.all([
    Shipment.countDocuments({ currentStatus: { $in: activeStatuses } }),
    Shipment.countDocuments({ currentStatus: { $ne: "DELIVERED" }, expectedDeliveryAt: { $lt: now } }),
    Shipment.countDocuments({ currentStatus: { $in: activeStatuses }, trackingHealth: "STALE" }),
    getInventoryForecast(),
    getShipmentRiskRadar(now)
  ]);
  const criticalItems = inventory.filter(({ status }) => status === "CRITICAL");
  const highRisk = radar.alerts.filter((alert) => alert.riskLevel === "CRITICAL" || alert.riskLevel === "HIGH").slice(0, 3);
  const date = new Intl.DateTimeFormat("en-CA", { timeZone: env.WHATSAPP_TIMEZONE }).format(now);
  const details = [
    `Good morning Michael — Oscar's ${date} operations briefing.`,
    `Active shipments: ${activeShipments}; overdue: ${delayedShipments}; stale tracking: ${staleTracking}.`,
    `Critical inventory items: ${criticalItems.length}.`
  ];
  if (criticalItems.length) {
    details.push(...criticalItems.slice(0, 3).map((item) => (
      `Stock: ${item.productName} at ${item.warehouse}, ${item.daysUntilStockout} days cover, suggested ${item.recommendedOrderQuantity} ${item.unit}.`
    )));
  }
  if (highRisk.length) {
    details.push(...highRisk.map((alert) => (
      `Risk: ${alert.trackingId} (${alert.riskLevel}, ${alert.riskScore}/100).`
    )));
  }
  details.push("Forecasts and routes are decision support; no orders or shipment routes were changed.");
  await sendMessageToMichael(details.join("\n"), `daily-briefing:${date}`);
}

export function startWhatsAppAutomation() {
  if (!isWhatsAppConfigured()) return () => {};

  let busy = false;
  const runCheck = async () => {
    if (busy) return;
    busy = true;
    try {
      await checkOperationalAlerts();
    } finally {
      busy = false;
    }
  };
  const monitor = setInterval(() => {
    void runCheck();
  }, env.MONITOR_INTERVAL_MS);
  monitor.unref();
  void runCheck();

  let briefingTask = null;
  try {
    if (!cron.validate(env.WHATSAPP_DAILY_CRON)) {
      throw new Error("WHATSAPP_DAILY_CRON is not a valid cron expression");
    }
    new Intl.DateTimeFormat("en-US", { timeZone: env.WHATSAPP_TIMEZONE });
    briefingTask = cron.schedule(env.WHATSAPP_DAILY_CRON, () => {
      void sendDailyBriefing().catch((error) => console.error("WhatsApp daily briefing failed:", error));
    }, { timezone: env.WHATSAPP_TIMEZONE });
  } catch (error) {
    console.error("WhatsApp daily briefing could not be scheduled:", error);
  }

  return () => {
    clearInterval(monitor);
    briefingTask?.stop();
    activeShipmentAlerts = new Set();
    activeInventoryAlerts = new Set();
    activeRiskAlerts = new Set();
  };
}
