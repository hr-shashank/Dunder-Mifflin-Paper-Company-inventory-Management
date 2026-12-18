import test from "node:test";
import assert from "node:assert/strict";
import { applyDisruptionToSnapshot, compareRecoveryStrategies } from "../services/recoveryPlanner.js";
import { estimateLocalRoute } from "../services/routeOptimizer.js";

function createScenario(overrides = {}) {
  const warehouses = [
    { warehouseId: "warehouse-main", warehouseCode: "MAIN", coordinates: [0, 0] },
    { warehouseId: "warehouse-west", warehouseCode: "WEST", coordinates: [1, 0] },
    { warehouseId: "warehouse-east", warehouseCode: "EAST", coordinates: [2, 0] }
  ];
  const suppliers = [
    { supplierId: "supplier-primary", supplierCode: "PRIMARY", name: "Primary", coordinates: [3, 0], leadTimeHours: 120, costPerBox: 1.2, capacityBoxes: 400 },
    { supplierId: "supplier-fast", supplierCode: "FAST", name: "Fast Paper", coordinates: [4, 0], leadTimeHours: 48, costPerBox: 1.45, capacityBoxes: 900 },
    { supplierId: "supplier-slow", supplierCode: "SLOW", name: "Slow Paper", coordinates: [5, 0], leadTimeHours: 72, costPerBox: 1.6, capacityBoxes: 900 }
  ];
  return {
    scenarioData: {
      order: { quantity: 1000, destinationWarehouseId: "warehouse-main", dueAt: new Date(Date.now() + 72 * 60 * 60 * 1000) },
      disruption: { primarySupplierId: "supplier-primary" },
      warehouses,
      suppliers,
      routing: {
        vehicleSpeedKmh: 50,
        roadFactor: 1.25,
        uncertaintyFraction: 0.25,
        vehicleBreakdownDelayHours: 0,
        transferFreightPerBoxKm: 0.015,
        supplierFreightPerBoxKm: 0.01,
        method: "LOCAL_DISTANCE_ESTIMATE"
      },
      baseline: {
        orderQuantity: 1000,
        primarySupplierDelayHours: 120,
        roadFactor: 1.25,
        dueWindowHours: 72,
        suppliers: suppliers.map(({ supplierId, leadTimeHours, capacityBoxes }) => ({ supplierId, leadTimeHours, capacityBoxes })),
        warehouseBoxes: warehouses.map((warehouse, index) => ({
          warehouseId: warehouse.warehouseId,
          availableBoxes: [200, 500, 300][index]
        }))
      }
    },
    currentState: {
      revision: 0,
      shipment: { status: "DELAYED", expectedDeliveryAt: new Date() },
      inventory: [
        { warehouseId: "warehouse-main", warehouseCode: "MAIN", availableBoxes: 200 },
        { warehouseId: "warehouse-west", warehouseCode: "WEST", availableBoxes: 500 },
        { warehouseId: "warehouse-east", warehouseCode: "EAST", availableBoxes: 300 }
      ]
    },
    ...overrides
  };
}

test("local route estimate reports distance, travel time, and explicit uncertainty", () => {
  const route = estimateLocalRoute([0, 0], [1, 0]);

  assert.equal(route.method, "LOCAL_DISTANCE_ESTIMATE");
  assert.ok(route.estimatedRoadDistanceKm > route.directDistanceKm);
  assert.ok(route.estimatedHours > 0);
  assert.ok(route.uncertaintyHours > 0);
  assert.equal(estimateLocalRoute([0, 95], [1, 0]), null);
});

test("recovery comparison ranks feasible strategies by delivery time and flags late options", () => {
  const strategies = compareRecoveryStrategies(createScenario());
  const transfer = strategies.find(({ strategyId }) => strategyId === "transfer-available-stock");
  const supplierFast = strategies.find(({ strategyId }) => strategyId === "source-from-fast");
  const supplierSlow = strategies.find(({ strategyId }) => strategyId === "source-from-slow");

  assert.ok(transfer.feasible);
  assert.equal(transfer.inventoryImpact.destinationAfterDeliveryBoxes, 1000);
  assert.ok(supplierFast.feasible);
  assert.equal(supplierSlow.feasible, false);
  assert.match(supplierSlow.infeasibleReason, /due window/);
  assert.equal(strategies.find(({ feasible }) => feasible).strategyId, "transfer-available-stock");
});

test("recovery comparison does not offer a transfer when alternate warehouses cannot cover the gap", () => {
  const scenario = createScenario();
  scenario.currentState.inventory[1].availableBoxes = 100;
  scenario.currentState.inventory[2].availableBoxes = 100;

  const strategies = compareRecoveryStrategies(scenario);

  assert.equal(strategies.some(({ strategyId }) => strategyId === "transfer-available-stock"), false);
  assert.ok(strategies.some(({ strategyId }) => strategyId === "source-from-fast" && strategyId.includes("fast")));
  assert.ok(strategies.some(({ label }) => label.includes("Combine warehouse transfers")));
});

test("digital-twin demand and warehouse disruptions modify only the scenario snapshot", () => {
  const scenario = createScenario();
  const now = new Date("2026-01-01T00:00:00.000Z");
  const demandSurge = applyDisruptionToSnapshot(scenario, {
    type: "DEMAND_SURGE",
    increasePercent: 50
  }, now);

  assert.equal(demandSurge.scenarioData.order.quantity, 1500);
  assert.equal(scenario.scenarioData.order.quantity, 1000);
  assert.equal(demandSurge.currentState.revision, 1);
  assert.equal(demandSurge.currentState.shipment.expectedDeliveryAt.toISOString(), "2026-01-06T00:00:00.000Z");

  const shortage = applyDisruptionToSnapshot(scenario, {
    type: "WAREHOUSE_SHORTAGE",
    warehouseCode: "MAIN",
    quantityBoxes: 100
  }, now);
  assert.equal(shortage.currentState.inventory[0].availableBoxes, 100);
  assert.throws(
    () => applyDisruptionToSnapshot(scenario, {
      type: "WAREHOUSE_SHORTAGE",
      warehouseCode: "MAIN",
      quantityBoxes: 201
    }, now),
    (error) => error.code === "SHORTAGE_EXCEEDS_STOCK"
  );
});

test("digital twin handles missing shipments, supplier failure, vehicle breakdown, and road closures", () => {
  const scenario = createScenario();
  const missing = applyDisruptionToSnapshot(scenario, { type: "MISSING_SHIPMENT" });
  const failure = applyDisruptionToSnapshot(scenario, { type: "SUPPLIER_FAILURE" });
  const breakdown = applyDisruptionToSnapshot(scenario, { type: "VEHICLE_BREAKDOWN", delayHours: 12 });
  const closure = applyDisruptionToSnapshot(scenario, { type: "ROAD_CLOSURE", roadFactor: 2 });
  const delay = applyDisruptionToSnapshot(scenario, { type: "SUPPLIER_DELAY", delayHours: 24 });

  assert.equal(missing.currentState.shipment.status, "MISSING");
  assert.equal(failure.currentState.shipment.status, "SUPPLIER_FAILED");
  assert.equal(failure.scenarioData.suppliers[0].availability, "FAILED");
  assert.equal(failure.scenarioData.suppliers[0].capacityBoxes, 0);
  assert.equal(breakdown.currentState.shipment.vehicleStatus, "BROKEN");
  assert.equal(breakdown.scenarioData.routing.vehicleBreakdownDelayHours, 12);
  assert.equal(closure.scenarioData.routing.roadFactor, 2);
  assert.equal(delay.scenarioData.disruption.primarySupplierDelayHours, 144);
  assert.ok(compareRecoveryStrategies(closure).find(({ strategyId }) => strategyId === "transfer-available-stock").estimatedDeliveryHours
    > compareRecoveryStrategies(scenario).find(({ strategyId }) => strategyId === "transfer-available-stock").estimatedDeliveryHours);
});
