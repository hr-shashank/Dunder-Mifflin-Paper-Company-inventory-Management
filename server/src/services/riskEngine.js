import Shipment from "../models/Shipment.js";
import { env } from "../config/env.js";
import { predictLateDelivery } from "./mlPredictor.js";

const activeStatuses = ["CREATED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"];
const MAX_ACTIVE_SHIPMENTS = 500;
const MAX_TRAINING_SHIPMENTS = 5000;
const EARTH_RADIUS_KM = 6371;
const ROUTE_DEVIATION_THRESHOLD_KM = 5;

function haversineDistanceKm([longitudeA, latitudeA], [longitudeB, latitudeB]) {
  const radians = (degrees) => degrees * Math.PI / 180;
  const latitudeDelta = radians(latitudeB - latitudeA);
  const longitudeDelta = radians(longitudeB - longitudeA);
  const haversine = Math.sin(latitudeDelta / 2) ** 2
    + Math.cos(radians(latitudeA)) * Math.cos(radians(latitudeB)) * Math.sin(longitudeDelta / 2) ** 2;
  return 2 * EARTH_RADIUS_KM * Math.asin(Math.sqrt(haversine));
}

function pointCoordinates(point) {
  return Array.isArray(point) ? point : point?.coordinates;
}

export function getRouteDistanceKm(route = []) {
  const coordinates = route.map(pointCoordinates).filter((point) => Array.isArray(point) && point.length === 2);
  return coordinates.slice(1).reduce(
    (distance, point, index) => distance + haversineDistanceKm(coordinates[index], point),
    0
  );
}

function distanceToSegmentKm(point, start, end) {
  const latitudeScale = Math.cos(point[1] * Math.PI / 180);
  const project = ([longitude, latitude]) => [
    (longitude - point[0]) * Math.PI / 180 * EARTH_RADIUS_KM * latitudeScale,
    (latitude - point[1]) * Math.PI / 180 * EARTH_RADIUS_KM
  ];
  const [startX, startY] = project(start);
  const [endX, endY] = project(end);
  const segmentX = endX - startX;
  const segmentY = endY - startY;
  const segmentLengthSquared = segmentX ** 2 + segmentY ** 2;
  const nearest = segmentLengthSquared === 0
    ? 0
    : Math.max(0, Math.min(1, -(startX * segmentX + startY * segmentY) / segmentLengthSquared));
  return Math.hypot(startX + nearest * segmentX, startY + nearest * segmentY);
}

export function getRouteDeviationKm(location, route = []) {
  const current = pointCoordinates(location);
  const points = route.map(pointCoordinates).filter((point) => Array.isArray(point) && point.length === 2);
  if (!Array.isArray(current) || current.length !== 2 || points.length < 2) return null;

  return points.slice(1).reduce((minimum, end, index) => (
    Math.min(minimum, distanceToSegmentKm(current, points[index], end))
  ), Number.POSITIVE_INFINITY);
}

function numericFeature(value, minimum) {
  const number = Number(value);
  return Number.isFinite(number) && number >= minimum ? number : null;
}

function getModelFeatures(shipment) {
  const createdAt = new Date(shipment.createdAt).getTime();
  const expectedDeliveryAt = new Date(shipment.expectedDeliveryAt).getTime();
  const quantity = numericFeature(shipment.quantity, 0.01);
  const plannedLeadHours = (expectedDeliveryAt - createdAt) / 3_600_000;
  const routeDistanceKm = getRouteDistanceKm(shipment.route);
  if (!Number.isFinite(plannedLeadHours) || plannedLeadHours < 0.01 || quantity === null) return null;
  if (routeDistanceKm > 40000 || plannedLeadHours > 87600 || quantity > 1_000_000_000) return null;
  return { routeDistanceKm, quantity, plannedLeadHours };
}

function buildTrainingRecords(shipments) {
  return shipments.flatMap((shipment) => {
    const features = getModelFeatures(shipment);
    if (!features || !shipment.actualDeliveryAt) return [];
    return [{
      features,
      late: new Date(shipment.actualDeliveryAt).getTime() > new Date(shipment.expectedDeliveryAt).getTime()
    }];
  });
}

export function assessShipmentRisk(shipment, {
  now = new Date(),
  staleAfterMinutes = env.STALE_AFTER_MINUTES,
  lateProbability = null
} = {}) {
  const timestamp = now instanceof Date ? now.getTime() : new Date(now).getTime();
  const expectedAt = new Date(shipment.expectedDeliveryAt).getTime();
  const lastGpsAt = new Date(shipment.lastLocationUpdate || shipment.createdAt).getTime();
  const gpsGapMinutes = Number.isFinite(lastGpsAt) ? Math.max(0, (timestamp - lastGpsAt) / 60_000) : null;
  const routeDeviationKm = getRouteDeviationKm(shipment.currentLocation, shipment.route);
  const reasons = [];
  let riskScore = 0;

  if (Number.isFinite(expectedAt) && expectedAt < timestamp) {
    const overdueMinutes = Math.floor((timestamp - expectedAt) / 60_000);
    riskScore += 50 + Math.min(25, Math.floor(overdueMinutes / 60) * 5);
    reasons.push({
      code: "OVERDUE",
      evidence: `Expected delivery passed ${overdueMinutes} minutes ago.`
    });
  }

  if (shipment.trackingHealth === "STALE" || (gpsGapMinutes !== null && gpsGapMinutes > staleAfterMinutes)) {
    riskScore += 30;
    reasons.push({
      code: "MISSING_GPS",
      evidence: gpsGapMinutes === null
        ? "No usable GPS update timestamp is available."
        : `Last GPS update was ${Math.round(gpsGapMinutes)} minutes ago; the threshold is ${staleAfterMinutes} minutes.`
    });
  }

  if (!pointCoordinates(shipment.currentLocation)) {
    riskScore += 15;
    reasons.push({ code: "NO_CURRENT_LOCATION", evidence: "The shipment has no current GPS location." });
  } else if (routeDeviationKm !== null && routeDeviationKm > ROUTE_DEVIATION_THRESHOLD_KM) {
    riskScore += 30;
    reasons.push({
      code: "ROUTE_DEVIATION",
      evidence: `Current location is ${routeDeviationKm.toFixed(1)} km from the configured route.`
    });
  }

  if (lateProbability !== null && Number.isFinite(lateProbability)) {
    riskScore += Math.round(lateProbability * 25);
    if (lateProbability >= 0.65) {
      reasons.push({
        code: "ML_PREDICTED_LATE",
        evidence: `Validated Python model estimates a ${Math.round(lateProbability * 100)}% late-delivery probability.`
      });
    }
  }

  const score = Math.min(100, riskScore);
  return {
    shipmentId: String(shipment._id),
    trackingId: shipment.trackingId,
    orderReference: shipment.orderReference,
    customer: shipment.customerId?.name || "Unknown customer",
    customerId: shipment.customerId?._id ? String(shipment.customerId._id) : null,
    productName: shipment.productName,
    quantity: shipment.quantity,
    unit: shipment.unit || "boxes",
    supplier: shipment.supplierId?.name || "Unknown supplier",
    supplierId: shipment.supplierId?._id ? String(shipment.supplierId._id) : shipment.supplierId ? String(shipment.supplierId) : null,
    currentStatus: shipment.currentStatus,
    expectedDeliveryAt: shipment.expectedDeliveryAt,
    riskScore: score,
    riskLevel: score >= 75 ? "CRITICAL" : score >= 50 ? "HIGH" : score >= 25 ? "MEDIUM" : "LOW",
    predictedLate: score >= 50 || (lateProbability !== null && lateProbability >= 0.65),
    lateProbability,
    gpsGapMinutes: gpsGapMinutes === null ? null : Math.round(gpsGapMinutes),
    routeDeviationKm: routeDeviationKm === null ? null : Math.round(routeDeviationKm * 10) / 10,
    reasons
  };
}

export async function getShipmentRiskRadar(now = new Date()) {
  const [shipments, completedShipments] = await Promise.all([
    Shipment.find({ currentStatus: { $in: activeStatuses } })
      .sort({ expectedDeliveryAt: 1 })
      .limit(MAX_ACTIVE_SHIPMENTS)
      .populate("customerId", "customerCode name")
      .populate("supplierId", "supplierCode name")
      .lean(),
    Shipment.find({ currentStatus: "DELIVERED", actualDeliveryAt: { $ne: null } })
      .select("route quantity createdAt expectedDeliveryAt actualDeliveryAt")
      .sort({ actualDeliveryAt: -1 })
      .limit(MAX_TRAINING_SHIPMENTS)
      .lean()
  ]);
  const training = buildTrainingRecords(completedShipments);
  const currentRecords = shipments.flatMap((shipment) => {
    const features = getModelFeatures(shipment);
    return features ? [{ shipmentId: String(shipment._id), features }] : [];
  });
  const model = await predictLateDelivery({ training, shipments: currentRecords });
  const probabilityByShipment = new Map(
    (model.predictions || []).map(({ shipmentId, lateProbability }) => [shipmentId, lateProbability])
  );
  const alerts = shipments
    .map((shipment) => assessShipmentRisk(shipment, {
      now,
      staleAfterMinutes: env.STALE_AFTER_MINUTES,
      lateProbability: probabilityByShipment.get(String(shipment._id)) ?? null
    }))
    .sort((left, right) => right.riskScore - left.riskScore || left.expectedDeliveryAt - right.expectedDeliveryAt);

  return {
    generatedAt: now.toISOString(),
    model: {
      status: model.status,
      reason: model.reason || null,
      trainingSamples: model.trainingSamples || 0,
      classCounts: model.classCounts || null,
      validation: model.validation || null
    },
    summary: {
      activeShipments: alerts.length,
      critical: alerts.filter((alert) => alert.riskLevel === "CRITICAL").length,
      high: alerts.filter((alert) => alert.riskLevel === "HIGH").length,
      predictedLate: alerts.filter((alert) => alert.predictedLate).length,
      missingGps: alerts.filter((alert) => alert.reasons.some(({ code }) => code === "MISSING_GPS")).length,
      routeDeviations: alerts.filter((alert) => alert.reasons.some(({ code }) => code === "ROUTE_DEVIATION")).length
    },
    alerts
  };
}
