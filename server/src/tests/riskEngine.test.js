import test from "node:test";
import assert from "node:assert/strict";
import {
  assessShipmentRisk,
  getRouteDeviationKm,
  getRouteDistanceKm
} from "../services/riskEngine.js";

const route = [
  { type: "Point", coordinates: [-75.7, 41.4] },
  { type: "Point", coordinates: [-75.6, 41.4] }
];

test("route distance and deviation use the configured path segments", () => {
  const distance = getRouteDistanceKm(route);
  const onRoute = getRouteDeviationKm({ coordinates: [-75.65, 41.4] }, route);
  const offRoute = getRouteDeviationKm({ coordinates: [-75.65, 41.5] }, route);

  assert.ok(distance > 8 && distance < 9);
  assert.ok(onRoute < 0.01);
  assert.ok(offRoute > 10);
});

test("shipment risk explains overdue delivery, stale GPS, and route deviation", () => {
  const now = new Date("2026-12-18T12:00:00.000Z");
  const risk = assessShipmentRisk({
    _id: "shipment-1",
    trackingId: "DM-1",
    orderReference: "ORD-1",
    productName: "Paper boxes",
    quantity: 1000,
    currentStatus: "IN_TRANSIT",
    trackingHealth: "FRESH",
    createdAt: new Date("2026-12-18T08:00:00.000Z"),
    lastLocationUpdate: new Date("2026-12-18T11:00:00.000Z"),
    expectedDeliveryAt: new Date("2026-12-18T11:30:00.000Z"),
    currentLocation: { coordinates: [-75.65, 41.5] },
    route,
    customerId: { _id: "customer-1", name: "Paper Store" },
    supplierId: { _id: "supplier-1", name: "Paper Mill" }
  }, { now, staleAfterMinutes: 5 });

  assert.equal(risk.riskLevel, "CRITICAL");
  assert.equal(risk.predictedLate, true);
  assert.deepEqual(risk.reasons.map(({ code }) => code), ["OVERDUE", "MISSING_GPS", "ROUTE_DEVIATION"]);
  assert.match(risk.reasons[0].evidence, /30 minutes ago/);
});
