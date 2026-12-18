import mongoose from "mongoose";
import AuditLog from "../models/AuditLog.js";
import RecoveryPlan from "../models/RecoveryPlan.js";
import Simulation from "../models/Simulation.js";
import Supplier from "../models/Supplier.js";
import Warehouse from "../models/Warehouse.js";
import { ApiError } from "../utils/ApiError.js";
import { estimateLocalRoute } from "./routeOptimizer.js";
import { getSupplierScorecards } from "./supplierScorecardService.js";

const SCENARIO_KEY = "URGENT-1000-PAPER-BOXES-V1";
const SCENARIO_KEY_PATTERN = new RegExp(`^${SCENARIO_KEY}(-|$)`);
const BOX_ORDER_QUANTITY = 1000;
const DEMO_ASSUMPTIONS = Object.freeze({
  mainWarehouseBoxes: 200,
  alternateWarehouseBoxes: [500, 300],
  supplierCostsPerBox: [1.2, 1.45, 1.6],
  supplierCapacities: [400, 900, 700],
  supplierLeadHours: [120, 48, 72],
  supplierFreightPerBoxKm: 0.01,
  transferFreightPerBoxKm: 0.015,
  vehicleSpeedKmh: 50
});

function coordinatesOf(point) {
  const coordinates = point?.coordinates;
  return Array.isArray(coordinates) && coordinates.length === 2 ? coordinates : null;
}

function toId(value) {
  return value == null ? null : value.toString();
}

function getWarehouseRoute(sourceWarehouse, destinationWarehouse, scenarioData) {
  return addVehicleDelay(estimateLocalRoute(
    sourceWarehouse.coordinates,
    destinationWarehouse.coordinates,
    {
      speedKmh: scenarioData.routing.vehicleSpeedKmh,
      roadFactor: scenarioData.routing.roadFactor,
      uncertaintyFraction: scenarioData.routing.uncertaintyFraction
    }
  ), scenarioData.routing.vehicleBreakdownDelayHours);
}

function addVehicleDelay(route, delayHours = 0) {
  if (!route) return null;
  const delay = Number(delayHours) || 0;
  return { ...route, estimatedHours: Math.round((route.estimatedHours + delay) * 10) / 10 };
}

export async function getOrCreateUrgentDemoScenario(userId) {
  const existing = await Simulation.findOne({
    scenarioKey: { $regex: SCENARIO_KEY_PATTERN },
    isDemo: true,
    status: "DISRUPTED"
  }).sort({ createdAt: -1 });
  if (existing) return existing;

  const [suppliers, warehouses, scorecards] = await Promise.all([
    Supplier.find({ operationalStatus: "ACTIVE" }).sort({ supplierCode: 1 }).limit(3).lean(),
    Warehouse.find({ operationalStatus: "ACTIVE" }).sort({ warehouseCode: 1 }).limit(3).lean(),
    getSupplierScorecards()
  ]);
  if (suppliers.length < 3 || warehouses.length < 3) {
    throw new ApiError(
      409,
      "The demo scenario needs at least three active suppliers and three active warehouses",
      "DEMO_REFERENCE_DATA_MISSING"
    );
  }
  if ([...suppliers, ...warehouses].some((record) => !coordinatesOf(record.location))) {
    throw new ApiError(409, "Supplier and warehouse coordinates are required for local route estimates", "ROUTE_DATA_MISSING");
  }

  const destination = warehouses[0];
  const warehouseStocks = [
    DEMO_ASSUMPTIONS.mainWarehouseBoxes,
    ...DEMO_ASSUMPTIONS.alternateWarehouseBoxes
  ];
  const scorecardBySupplier = new Map(scorecards.map((scorecard) => [scorecard.supplierId, scorecard]));
  const supplierOffers = suppliers.map((supplier, index) => {
    const scorecard = scorecardBySupplier.get(supplier._id.toString());
    return {
      supplierId: supplier._id,
      supplierCode: supplier.supplierCode,
      name: supplier.name,
      coordinates: coordinatesOf(supplier.location),
      leadTimeHours: DEMO_ASSUMPTIONS.supplierLeadHours[index],
      costPerBox: DEMO_ASSUMPTIONS.supplierCostsPerBox[index],
      capacityBoxes: DEMO_ASSUMPTIONS.supplierCapacities[index],
      historicalOnTimeRate: scorecard?.onTimeRate ?? null,
      historicalDeliverySamples: scorecard?.onTimeSampleCount ?? 0,
      historicalDelayRate: scorecard?.historicalDelayRate ?? null,
      offerDataIsSimulated: true
    };
  });
  const warehouseSnapshots = warehouses.map((warehouse, index) => ({
    warehouseId: warehouse._id,
    warehouseCode: warehouse.warehouseCode,
    name: warehouse.name,
    coordinates: coordinatesOf(warehouse.location),
    availableBoxes: warehouseStocks[index],
    inventoryDataIsSimulated: true
  }));
  const scenarioData = {
    order: {
      orderReference: "DM-DEMO-URGENT-1000",
      productName: "Dunder Mifflin paper boxes",
      quantity: BOX_ORDER_QUANTITY,
      unit: "boxes",
      customerLabel: "Isolated demo customer",
      destinationWarehouseId: destination._id,
      destinationWarehouseCode: destination.warehouseCode,
      dueAt: new Date(Date.now() + 72 * 60 * 60 * 1000)
    },
    disruption: {
      type: "SUPPLIER_DELAY",
      description: "The primary supplier is delayed while the destination warehouse has insufficient stock.",
      primarySupplierId: suppliers[0]._id,
      primarySupplierDelayHours: DEMO_ASSUMPTIONS.supplierLeadHours[0]
    },
    suppliers: supplierOffers,
    warehouses: warehouseSnapshots,
    routing: {
      method: "LOCAL_DISTANCE_ESTIMATE",
      vehicleSpeedKmh: DEMO_ASSUMPTIONS.vehicleSpeedKmh,
      roadFactor: 1.25,
      transferFreightPerBoxKm: DEMO_ASSUMPTIONS.transferFreightPerBoxKm,
      supplierFreightPerBoxKm: DEMO_ASSUMPTIONS.supplierFreightPerBoxKm,
      uncertaintyFraction: 0.25,
      vehicleBreakdownDelayHours: 0
    },
    baseline: {
      orderQuantity: BOX_ORDER_QUANTITY,
      primarySupplierDelayHours: DEMO_ASSUMPTIONS.supplierLeadHours[0],
      roadFactor: 1.25,
      dueWindowHours: 72,
      suppliers: supplierOffers.map(({ supplierId, leadTimeHours, capacityBoxes }) => ({
        supplierId: toId(supplierId),
        leadTimeHours,
        capacityBoxes
      })),
      warehouseBoxes: warehouseSnapshots.map(({ warehouseId, availableBoxes }) => ({
        warehouseId: toId(warehouseId),
        availableBoxes
      }))
    },
    assumptions: [
      "Inventory quantities, supplier costs, capacities, and lead times are synthetic demo inputs.",
      "Supplier and warehouse identities and coordinates are read from operational reference records.",
      "Local route distances use a road-distance factor and are not live traffic or road-network routes."
    ]
  };
  const currentState = {
    revision: 0,
    shipment: {
      trackingId: "DM-DEMO-SHIPMENT-1000",
      status: "DELAYED",
      assignedSupplierId: toId(suppliers[0]._id),
      assignedSupplierCode: suppliers[0].supplierCode,
      assignedDriverId: null,
      assignedVehicle: null,
      vehicleStatus: "AVAILABLE",
      gpsStatus: "FRESH",
      expectedDeliveryAt: new Date(Date.now() + DEMO_ASSUMPTIONS.supplierLeadHours[0] * 60 * 60 * 1000),
      supplierAssignments: []
    },
    inventory: warehouseSnapshots.map((warehouse) => ({
      warehouseId: toId(warehouse.warehouseId),
      warehouseCode: warehouse.warehouseCode,
      availableBoxes: warehouse.availableBoxes
    })),
    notifications: []
  };
  const session = await mongoose.startSession();
  let scenario;
  try {
    await session.withTransaction(async () => {
      const createdByAnotherRequest = await Simulation.findOne({
        scenarioKey: { $regex: SCENARIO_KEY_PATTERN },
        isDemo: true,
        status: "DISRUPTED"
      }).sort({ createdAt: -1 }).session(session);
      if (createdByAnotherRequest) {
        scenario = createdByAnotherRequest;
        return;
      }

      const existingKeys = await Simulation.find({ scenarioKey: { $regex: SCENARIO_KEY_PATTERN } })
        .select("scenarioKey").session(session).lean();
      const usedKeys = new Set(existingKeys.map(({ scenarioKey }) => scenarioKey));
      let scenarioKey = SCENARIO_KEY;
      let suffix = 2;
      while (usedKeys.has(scenarioKey)) scenarioKey = `${SCENARIO_KEY}-${suffix++}`;
      [scenario] = await Simulation.create([{
        scenarioKey,
        name: "Urgent 1,000-box order: delayed supplier and low warehouse stock",
        scenarioType: "SUPPLIER_DELAY",
        isDemo: true,
        scenarioData,
        currentState,
        createdBy: userId || null
      }], { session });
      await AuditLog.create([{
        action: "DEMO_SCENARIO_CREATED",
        entityType: "Simulation",
        entityId: scenario._id,
        actorId: userId || null,
        after: { scenarioKey: scenario.scenarioKey, isDemo: true },
        details: { simulationId: scenario._id, assumptions: scenarioData.assumptions }
      }], { session });
    });
    return scenario;
  } catch (error) {
    if (error?.code === 11000) {
      const createdByAnotherRequest = await Simulation.findOne({
        scenarioKey: { $regex: SCENARIO_KEY_PATTERN },
        isDemo: true,
        status: "DISRUPTED"
      }).sort({ createdAt: -1 });
      if (createdByAnotherRequest) return createdByAnotherRequest;
    }
    throw error;
  } finally {
    await session.endSession();
  }
}

function buildTransferAllocations(scenario, shortfall) {
  const destinationId = toId(scenario.scenarioData.order.destinationWarehouseId);
  const destination = scenario.scenarioData.warehouses.find((warehouse) => toId(warehouse.warehouseId) === destinationId);
  const remainingSources = scenario.currentState.inventory
    .filter((stock) => toId(stock.warehouseId) !== destinationId && stock.availableBoxes > 0)
    .map((stock) => ({
      ...stock,
      source: scenario.scenarioData.warehouses.find((warehouse) => toId(warehouse.warehouseId) === toId(stock.warehouseId))
    }))
    .filter((stock) => stock.source)
    .map((stock) => ({ ...stock, route: getWarehouseRoute(stock.source, destination, scenario.scenarioData) }))
    .filter((stock) => stock.route)
    .sort((left, right) => left.route.estimatedHours - right.route.estimatedHours);

  let remaining = shortfall;
  const allocations = [];
  for (const stock of remainingSources) {
    if (remaining <= 0) break;
    const quantity = Math.min(remaining, stock.availableBoxes);
    allocations.push({
      sourceWarehouseId: stock.warehouseId,
      sourceWarehouseCode: stock.warehouseCode,
      quantityBoxes: quantity,
      route: stock.route
    });
    remaining -= quantity;
  }
  return { allocations, unmetBoxes: remaining };
}

function supplierRoute(supplier, destination, scenarioData) {
  return addVehicleDelay(estimateLocalRoute(
    supplier.coordinates,
    destination.coordinates,
    {
      speedKmh: scenarioData.routing.vehicleSpeedKmh,
      roadFactor: scenarioData.routing.roadFactor,
      uncertaintyFraction: scenarioData.routing.uncertaintyFraction
    }
  ), scenarioData.routing.vehicleBreakdownDelayHours);
}

function estimateStrategyCost(transferAllocations, supplierAllocations, scenarioData) {
  const transferCost = transferAllocations.reduce((sum, allocation) => (
    sum + allocation.quantityBoxes * allocation.route.estimatedRoadDistanceKm
      * scenarioData.routing.transferFreightPerBoxKm
  ), 0);
  const supplierCost = supplierAllocations.reduce((sum, allocation) => (
    sum + allocation.quantityBoxes * (
      allocation.costPerBox + allocation.route.estimatedRoadDistanceKm
        * scenarioData.routing.supplierFreightPerBoxKm
    )
  ), 0);
  return Math.round((transferCost + supplierCost) * 100) / 100;
}

function makeStrategy({ id, label, transferAllocations, supplierAllocations, scenario, startingStock, shortfall }) {
  const routeHours = [
    ...transferAllocations.map((allocation) => allocation.route.estimatedHours),
    ...supplierAllocations.map((allocation) => allocation.leadTimeHours + allocation.route.estimatedHours)
  ];
  const estimatedHours = routeHours.length ? Math.max(...routeHours) : 0;
  const transferredBoxes = transferAllocations.reduce((sum, allocation) => sum + allocation.quantityBoxes, 0);
  const supplierBoxes = supplierAllocations.reduce((sum, allocation) => sum + allocation.quantityBoxes, 0);
  const totalCost = estimateStrategyCost(transferAllocations, supplierAllocations, scenario.scenarioData);
  const hasCapacity = transferredBoxes + supplierBoxes >= shortfall;
  const dueWindowHours = Math.max(
    0,
    (new Date(scenario.scenarioData.order.dueAt).getTime() - Date.now()) / (60 * 60 * 1000)
  );
  const meetsDueWindow = estimatedHours <= dueWindowHours;

  return {
    strategyId: id,
    label,
    feasible: hasCapacity && Number.isFinite(estimatedHours) && meetsDueWindow,
    infeasibleReason: !hasCapacity
      ? `The strategy leaves ${shortfall - transferredBoxes - supplierBoxes} boxes uncovered.`
      : meetsDueWindow ? null : "Estimated arrival is later than the order's remaining due window.",
    estimatedDeliveryHours: Math.round(estimatedHours * 10) / 10,
    dueWindowHours: Math.round(dueWindowHours * 10) / 10,
    estimatedCost: totalCost,
    currency: "USD",
    transferAllocations,
    supplierAllocations,
    inventoryImpact: {
      destinationStartingBoxes: startingStock,
      transferredBoxes,
      supplierBoxes,
      destinationAfterDeliveryBoxes: startingStock + transferredBoxes + supplierBoxes,
      orderQuantityBoxes: scenario.scenarioData.order.quantity
    },
    routeMethod: scenario.scenarioData.routing.method
  };
}

export function compareRecoveryStrategies(scenario) {
  const order = scenario.scenarioData.order;
  const destinationId = toId(order.destinationWarehouseId);
  const startingStock = scenario.currentState.inventory
    .find((stock) => toId(stock.warehouseId) === destinationId)?.availableBoxes ?? 0;
  const shortfall = Math.max(0, order.quantity - startingStock);
  const destination = scenario.scenarioData.warehouses.find((warehouse) => toId(warehouse.warehouseId) === destinationId);
  const transferOptions = buildTransferAllocations(scenario, shortfall);
  const strategies = [];

  if (!transferOptions.unmetBoxes) {
    strategies.push(makeStrategy({
      id: "transfer-available-stock",
      label: "Transfer available warehouse stock",
      transferAllocations: transferOptions.allocations,
      supplierAllocations: [],
      scenario,
      startingStock,
      shortfall
    }));
  }

  const alternativeSuppliers = scenario.scenarioData.suppliers
    .filter((supplier) => toId(supplier.supplierId) !== toId(scenario.scenarioData.disruption.primarySupplierId))
    .map((supplier) => ({ ...supplier, route: supplierRoute(supplier, destination, scenario.scenarioData) }))
    .filter((supplier) => supplier.route);

  for (const supplier of alternativeSuppliers) {
    if (supplier.capacityBoxes > 0) {
      const supplierBoxes = Math.min(shortfall, supplier.capacityBoxes);
      strategies.push(makeStrategy({
        id: `source-from-${supplier.supplierCode.toLowerCase()}`,
        label: `Source shortfall from ${supplier.name}`,
        transferAllocations: [],
        supplierAllocations: [{
          supplierId: toId(supplier.supplierId),
          supplierCode: supplier.supplierCode,
          quantityBoxes: supplierBoxes,
          leadTimeHours: supplier.leadTimeHours,
          costPerBox: supplier.costPerBox,
          historicalOnTimeRate: supplier.historicalOnTimeRate,
          historicalDeliverySamples: supplier.historicalDeliverySamples,
          historicalDelayRate: supplier.historicalDelayRate,
          route: supplier.route
        }],
        scenario,
        startingStock,
        shortfall
      }));
    }

    const transferredBoxes = transferOptions.allocations.reduce((sum, allocation) => sum + allocation.quantityBoxes, 0);
    const supplierBoxesNeeded = Math.max(0, shortfall - transferredBoxes);
    if (transferredBoxes > 0 && supplierBoxesNeeded > 0 && supplier.capacityBoxes > 0) {
      strategies.push(makeStrategy({
        id: `split-transfer-${supplier.supplierCode.toLowerCase()}`,
        label: `Combine warehouse transfers with ${supplier.name}`,
        transferAllocations: transferOptions.allocations,
        supplierAllocations: [{
          supplierId: toId(supplier.supplierId),
          supplierCode: supplier.supplierCode,
          quantityBoxes: Math.min(supplierBoxesNeeded, supplier.capacityBoxes),
          leadTimeHours: supplier.leadTimeHours,
          costPerBox: supplier.costPerBox,
          historicalOnTimeRate: supplier.historicalOnTimeRate,
          historicalDeliverySamples: supplier.historicalDeliverySamples,
          historicalDelayRate: supplier.historicalDelayRate,
          route: supplier.route
        }],
        scenario,
        startingStock,
        shortfall
      }));
    }
  }

  return strategies.sort((left, right) => {
    if (left.feasible !== right.feasible) return left.feasible ? -1 : 1;
    return left.estimatedDeliveryHours - right.estimatedDeliveryHours || left.estimatedCost - right.estimatedCost;
  });
}

export function applyDisruptionToSnapshot(scenario, disruption, now = new Date()) {
  const baseline = scenario.scenarioData.baseline;
  const primarySupplierId = toId(scenario.scenarioData.disruption.primarySupplierId);
  const scenarioData = {
    ...scenario.scenarioData,
    order: {
      ...scenario.scenarioData.order,
      quantity: baseline.orderQuantity,
      dueAt: new Date(now.getTime() + baseline.dueWindowHours * 60 * 60 * 1000)
    },
    disruption: {
      ...scenario.scenarioData.disruption,
      type: "SUPPLIER_DELAY",
      primarySupplierDelayHours: baseline.primarySupplierDelayHours,
      primarySupplierFailed: false,
      additionalEvent: null
    },
    routing: {
      ...scenario.scenarioData.routing,
      roadFactor: baseline.roadFactor,
      vehicleBreakdownDelayHours: 0
    },
    suppliers: scenario.scenarioData.suppliers.map((supplier) => {
      const original = baseline.suppliers.find((item) => item.supplierId === toId(supplier.supplierId));
      return {
        ...supplier,
        leadTimeHours: original?.leadTimeHours ?? supplier.leadTimeHours,
        capacityBoxes: original?.capacityBoxes ?? supplier.capacityBoxes,
        availability: "AVAILABLE"
      };
    })
  };
  const currentState = {
    ...scenario.currentState,
    revision: (scenario.currentState.revision || 0) + 1,
    inventory: scenarioData.baseline.warehouseBoxes.map((warehouse) => ({
      warehouseId: warehouse.warehouseId,
      warehouseCode: scenarioData.warehouses.find((item) => toId(item.warehouseId) === warehouse.warehouseId)?.warehouseCode,
      availableBoxes: warehouse.availableBoxes
    })),
    shipment: {
      ...scenario.currentState.shipment,
      status: "DELAYED",
      gpsStatus: "FRESH",
      vehicleStatus: "AVAILABLE",
      expectedDeliveryAt: new Date(now.getTime() + baseline.primarySupplierDelayHours * 60 * 60 * 1000),
      supplierAssignments: [],
      warehouseTransfers: [],
      recoveryPlanId: null
    }
  };
  let eventDescription;

  switch (disruption.type) {
    case "SUPPLIER_FAILURE": {
      const primary = scenarioData.suppliers.find((supplier) => toId(supplier.supplierId) === primarySupplierId);
      if (!primary) throw new ApiError(409, "Primary supplier is missing from this scenario", "PRIMARY_SUPPLIER_MISSING");
      primary.capacityBoxes = 0;
      primary.availability = "FAILED";
      scenarioData.disruption.primarySupplierFailed = true;
      currentState.shipment.status = "SUPPLIER_FAILED";
      eventDescription = `Primary supplier ${primary.supplierCode} marked unavailable.`;
      break;
    }
    case "SUPPLIER_DELAY": {
      const primary = scenarioData.suppliers.find((supplier) => toId(supplier.supplierId) === primarySupplierId);
      const delayHours = baseline.primarySupplierDelayHours + disruption.delayHours;
      primary.leadTimeHours = delayHours;
      scenarioData.disruption.primarySupplierDelayHours = delayHours;
      currentState.shipment.expectedDeliveryAt = new Date(now.getTime() + delayHours * 60 * 60 * 1000);
      eventDescription = `Primary supplier delay increased by ${disruption.delayHours} hours.`;
      break;
    }
    case "MISSING_SHIPMENT":
      currentState.shipment.status = "MISSING";
      currentState.shipment.gpsStatus = "MISSING";
      currentState.shipment.expectedDeliveryAt = new Date(now.getTime() + 120 * 60 * 60 * 1000);
      eventDescription = "Demo shipment marked missing with no current GPS update.";
      break;
    case "WAREHOUSE_SHORTAGE": {
      const warehouse = currentState.inventory.find((stock) => stock.warehouseCode === disruption.warehouseCode);
      if (!warehouse) throw new ApiError(404, "Warehouse is not part of this demo scenario", "SCENARIO_WAREHOUSE_NOT_FOUND");
      if (warehouse.availableBoxes < disruption.quantityBoxes) {
        throw new ApiError(400, "Shortage quantity exceeds the selected warehouse's simulated stock", "SHORTAGE_EXCEEDS_STOCK");
      }
      warehouse.availableBoxes -= disruption.quantityBoxes;
      eventDescription = `${disruption.quantityBoxes} demo boxes removed from ${warehouse.warehouseCode}.`;
      break;
    }
    case "VEHICLE_BREAKDOWN":
      scenarioData.routing.vehicleBreakdownDelayHours = disruption.delayHours;
      currentState.shipment.vehicleStatus = "BROKEN";
      currentState.shipment.expectedDeliveryAt = new Date(
        now.getTime() + (baseline.primarySupplierDelayHours + disruption.delayHours) * 60 * 60 * 1000
      );
      eventDescription = `Demo vehicle breakdown adds ${disruption.delayHours} hours to route estimates.`;
      break;
    case "DEMAND_SURGE": {
      const newQuantity = Math.ceil(baseline.orderQuantity * (1 + disruption.increasePercent / 100));
      scenarioData.order.quantity = newQuantity;
      eventDescription = `Demo order demand increased by ${disruption.increasePercent}% to ${newQuantity} boxes.`;
      break;
    }
    case "ROAD_CLOSURE":
      scenarioData.routing.roadFactor = disruption.roadFactor;
      eventDescription = `Local route detour factor increased to ${disruption.roadFactor}.`;
      break;
    default:
      throw new ApiError(400, "Unsupported simulation disruption", "INVALID_DISRUPTION");
  }

  scenarioData.disruption.additionalEvent = {
    type: disruption.type,
    description: eventDescription,
    appliedAt: now,
    parameters: { ...disruption }
  };
  return { scenarioData, currentState, eventDescription };
}

export async function applyTwinDisruption(simulationId, disruption, actorId, io) {
  const session = await mongoose.startSession();
  let updatedScenario;
  try {
    await session.withTransaction(async () => {
      const scenario = await Simulation.findOne({ _id: simulationId, isDemo: true }).session(session);
      if (!scenario) throw new ApiError(404, "Demo scenario not found", "SCENARIO_NOT_FOUND");
      if (scenario.status === "RECOVERED") {
        throw new ApiError(409, "Start a fresh demo scenario before simulating another disruption", "SCENARIO_ALREADY_RECOVERED");
      }

      const before = {
        scenarioType: scenario.scenarioType,
        scenarioData: scenario.scenarioData,
        currentState: scenario.currentState
      };
      const changed = applyDisruptionToSnapshot(scenario, disruption);
      scenario.scenarioType = disruption.type;
      scenario.scenarioData = changed.scenarioData;
      scenario.currentState = changed.currentState;
      scenario.workflowVersion = (scenario.workflowVersion || 0) + 1;
      scenario.markModified("scenarioData");
      scenario.markModified("currentState");

      const openPlans = await RecoveryPlan.find({
        simulationId: scenario._id,
        status: { $in: ["PENDING_APPROVAL", "APPROVED"] }
      }).session(session);
      for (const plan of openPlans) {
        const previousStatus = plan.status;
        plan.status = "REJECTED";
        plan.explanation = {
          ...plan.explanation,
          approvalStatus: "REJECTED",
          rejectionReason: "Scenario changed; investigate the updated twin before approval."
        };
        await plan.save({ session });
        await AuditLog.create([{
          action: "RECOVERY_PLAN_INVALIDATED",
          entityType: "RecoveryPlan",
          entityId: plan._id,
          actorId: actorId || null,
          before: { status: previousStatus },
          after: { status: "REJECTED" },
          details: {
            simulationId: scenario._id,
            reason: "SCENARIO_CHANGED",
            sourceRevision: plan.sourceRevision,
            currentRevision: changed.currentState.revision,
            isDemo: true
          }
        }], { session });
      }

      await scenario.save({ session });
      await AuditLog.create([{
        action: "SIMULATION_DISRUPTION_APPLIED",
        entityType: "Simulation",
        entityId: scenario._id,
        actorId: actorId || null,
        before,
        after: {
          scenarioType: scenario.scenarioType,
          scenarioData: scenario.scenarioData,
          currentState: scenario.currentState
        },
        details: { simulationId: scenario._id, disruption: disruption.type, isDemo: true }
      }], { session });
      updatedScenario = scenario;
    });
  } finally {
    await session.endSession();
  }
  io?.to("operations").emit("simulation.updated", { simulationId: updatedScenario._id, isDemo: true });
  io?.to("operations").emit("simulation.disruption.applied", {
    simulationId: updatedScenario._id,
    disruption: updatedScenario.scenarioData.disruption.additionalEvent,
    isDemo: true
  });
  return updatedScenario;
}

export async function createRecoveryPlan(simulationId, requestedBy, io) {
  const scenario = await Simulation.findOne({ _id: simulationId, isDemo: true });
  if (!scenario) throw new ApiError(404, "Demo scenario not found", "SCENARIO_NOT_FOUND");
  if (scenario.status === "RECOVERED") {
    throw new ApiError(409, "This scenario is already recovered; start a fresh demo scenario to compare again", "SCENARIO_ALREADY_RECOVERED");
  }
  const existingPlan = await RecoveryPlan.findOne({
    simulationId: scenario._id,
    sourceRevision: scenario.currentState.revision || 0,
    status: { $in: ["PENDING_APPROVAL", "APPROVED"] }
  }).sort({ requestedAt: -1 });
  if (existingPlan) return existingPlan;
  const sourceRevision = scenario.currentState.revision || 0;
  const scenarioRevisionKey = `${scenario._id}:${sourceRevision}`;

  const strategies = compareRecoveryStrategies(scenario);
  const recommendation = strategies.find((strategy) => strategy.feasible);
  if (!recommendation) throw new ApiError(409, "No feasible recovery strategy can cover the order", "NO_FEASIBLE_STRATEGY");

  const order = scenario.scenarioData.order;
  const primarySupplier = scenario.scenarioData.suppliers.find(
    (supplier) => toId(supplier.supplierId) === toId(scenario.scenarioData.disruption.primarySupplierId)
  );
  const mainStock = scenario.currentState.inventory.find(
    (stock) => toId(stock.warehouseId) === toId(order.destinationWarehouseId)
  )?.availableBoxes ?? 0;
  const evidence = [
    `Urgent order ${order.orderReference} requires ${order.quantity} boxes; destination stock is ${mainStock} boxes.`,
    scenario.scenarioData.disruption.primarySupplierFailed
      ? `Primary supplier ${primarySupplier?.supplierCode || "unknown"} is marked unavailable in this scenario.`
      : `Primary supplier ${primarySupplier?.supplierCode || "unknown"} is delayed by ${scenario.scenarioData.disruption.primarySupplierDelayHours} hours.`,
    `Compared ${strategies.length} feasible or infeasible strategies using isolated demo offers, warehouse stocks, and local route estimates.`
  ];
  const additionalEvent = scenario.scenarioData.disruption.additionalEvent;
  if (additionalEvent?.description) evidence.splice(2, 0, `Additional simulated disruption: ${additionalEvent.description}`);
  const problem = `The primary supplier is ${scenario.scenarioData.disruption.primarySupplierFailed ? "unavailable" : "delayed"} and destination inventory cannot fulfill the urgent order.${additionalEvent?.description ? ` ${additionalEvent.description}` : ""}`;
  const planInput = {
    simulationId: scenario._id,
    scenarioRevisionKey,
    orderReference: order.orderReference,
    status: "PENDING_APPROVAL",
    problem,
    evidence,
    dataUsed: [
      "Operational supplier and warehouse identities and coordinates",
      "Historical supplier delivery outcomes when stored shipment records include delivery timestamps",
      "Synthetic demo-only box inventory, supplier costs, supplier capacities, and lead times",
      "Locally estimated route distances at the demo vehicle speed"
    ],
    strategies,
    recommendedStrategyId: recommendation.strategyId,
    explanation: {
      predictedImpact: `Without recovery, the destination is short ${Math.max(0, order.quantity - mainStock)} boxes. ${additionalEvent?.description || "The delayed primary supplier ETA exceeds the demo order window."}`,
      alternativesConsidered: strategies.map(({ strategyId, label, feasible, estimatedDeliveryHours, estimatedCost }) => ({
        strategyId,
        label,
        feasible,
        estimatedDeliveryHours,
        estimatedCost
      })),
      recommendationRule: "Among feasible options, recommend the shortest estimated delivery time, then the lowest estimated cost.",
      confidence: "Scenario estimate; supplier delay rates are historical frequencies, not calibrated forecasts.",
      uncertainty: [
        "Inventory, capacity, supplier cost, and lead-time values are synthetic demo assumptions.",
        "Routes use straight-line distance with a road factor; no live road, traffic, or carrier service is queried.",
        "Estimated travel times carry a 25% uncertainty allowance."
      ],
      approvalStatus: "PENDING_APPROVAL"
    },
    requestedBy: requestedBy || null,
    sourceRevision
  };
  let plan;
  let created = false;
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const currentScenario = await Simulation.findOne({
        _id: scenario._id,
        isDemo: true,
        status: "DISRUPTED",
        "currentState.revision": sourceRevision
      }).session(session);
      if (!currentScenario) {
        throw new ApiError(409, "Scenario changed during investigation; run the investigation again", "SCENARIO_REVISION_CHANGED");
      }
      const existing = await RecoveryPlan.findOne({ scenarioRevisionKey }).session(session);
      if (existing) {
        plan = existing;
        return;
      }
      currentScenario.workflowVersion = (currentScenario.workflowVersion || 0) + 1;
      await currentScenario.save({ session });
      [plan] = await RecoveryPlan.create([planInput], { session });
      await AuditLog.create([{
        action: "RECOVERY_PLAN_CREATED",
        entityType: "RecoveryPlan",
        entityId: plan._id,
        actorId: requestedBy || null,
        after: { status: plan.status, recommendedStrategyId: plan.recommendedStrategyId },
        details: { simulationId: scenario._id, orderReference: plan.orderReference, isDemo: true }
      }], { session });
      created = true;
    });
  } catch (error) {
    if (error?.code === 11000) {
      const competingPlan = await RecoveryPlan.findOne({ scenarioRevisionKey });
      if (competingPlan) {
        plan = competingPlan;
      } else {
        throw error;
      }
    } else {
      throw error;
    }
  } finally {
    await session.endSession();
  }
  if (created) io?.to("operations").emit("recovery.plan.created", { planId: plan._id, simulationId: scenario._id, isDemo: true });
  return plan;
}

export async function approveRecoveryPlan(planId, strategyId, actorId, io) {
  const session = await mongoose.startSession();
  let approvedPlan;
  try {
    await session.withTransaction(async () => {
      const plan = await RecoveryPlan.findOne({ _id: planId, status: "PENDING_APPROVAL" }).session(session);
      if (!plan) throw new ApiError(409, "Recovery plan is no longer awaiting approval", "PLAN_NOT_PENDING");
      const scenario = await Simulation.findOne({ _id: plan.simulationId, isDemo: true }).session(session);
      if (!scenario || scenario.status !== "DISRUPTED" ||
          (scenario.currentState.revision || 0) !== plan.sourceRevision) {
        throw new ApiError(409, "Scenario changed after this plan was created; investigate again before approval", "SCENARIO_REVISION_CHANGED");
      }
      const strategy = plan.strategies.find((candidate) => candidate.strategyId === strategyId);
      if (!strategy || !strategy.feasible) {
        throw new ApiError(400, "Select a feasible strategy from this recovery plan", "INVALID_STRATEGY");
      }

      plan.status = "APPROVED";
      plan.selectedStrategyId = strategyId;
      plan.approvedBy = actorId;
      plan.approvedAt = new Date();
      plan.explanation = { ...plan.explanation, approvalStatus: "APPROVED" };
      scenario.workflowVersion = (scenario.workflowVersion || 0) + 1;
      await scenario.save({ session });
      await plan.save({ session });
      await AuditLog.create([{
        action: "RECOVERY_PLAN_APPROVED",
        entityType: "RecoveryPlan",
        entityId: plan._id,
        actorId,
        before: { status: "PENDING_APPROVAL" },
        after: { status: "APPROVED", selectedStrategyId: strategyId },
        details: { simulationId: plan.simulationId, isDemo: true }
      }], { session });
      approvedPlan = plan;
    });
  } finally {
    await session.endSession();
  }
  io?.to("operations").emit("recovery.plan.approved", { planId: approvedPlan._id, isDemo: true });
  return approvedPlan;
}

function applyStrategyToState(scenario, strategy) {
  const currentState = structuredClone(scenario.currentState);
  const destinationId = toId(scenario.scenarioData.order.destinationWarehouseId);
  const inventoryByWarehouse = new Map(currentState.inventory.map((stock) => [toId(stock.warehouseId), stock]));
  const destinationStock = inventoryByWarehouse.get(destinationId);
  if (!destinationStock) throw new ApiError(409, "Destination inventory snapshot is missing", "DESTINATION_STOCK_MISSING");

  for (const allocation of strategy.transferAllocations) {
    const source = inventoryByWarehouse.get(toId(allocation.sourceWarehouseId));
    if (!source || source.availableBoxes < allocation.quantityBoxes) {
      throw new ApiError(409, "Demo warehouse stock changed; regenerate the recovery plan", "STOCK_CHANGED");
    }
    source.availableBoxes -= allocation.quantityBoxes;
    destinationStock.availableBoxes += allocation.quantityBoxes;
  }
  const suppliedBoxes = strategy.supplierAllocations.reduce((sum, allocation) => sum + allocation.quantityBoxes, 0);
  destinationStock.availableBoxes += suppliedBoxes;
  if (destinationStock.availableBoxes < scenario.scenarioData.order.quantity) {
    throw new ApiError(409, "Approved strategy no longer covers the order", "RECOVERY_QUANTITY_SHORT");
  }

  currentState.revision = (currentState.revision || 0) + 1;
  currentState.shipment = {
    ...currentState.shipment,
    status: "RECOVERY_ASSIGNED",
    assignedSupplierId: strategy.supplierAllocations.length === 1 ? strategy.supplierAllocations[0].supplierId : null,
    assignedSupplierCode: strategy.supplierAllocations.length === 1
      ? strategy.supplierAllocations[0].supplierCode
      : strategy.supplierAllocations.length ? "MULTI_SUPPLIER" : "WAREHOUSE_TRANSFER",
    supplierAssignments: strategy.supplierAllocations,
    warehouseTransfers: strategy.transferAllocations,
    expectedDeliveryAt: new Date(Date.now() + strategy.estimatedDeliveryHours * 60 * 60 * 1000)
  };
  const message = `Demo recovery assigned for ${scenario.scenarioData.order.quantity} boxes; estimated arrival in ${strategy.estimatedDeliveryHours} hours.`;
  currentState.notifications.push(
    { audience: "SIMULATED_DRIVER", message, isDemo: true, createdAt: new Date() },
    { audience: "SIMULATED_CUSTOMER", message, isDemo: true, createdAt: new Date() }
  );
  return currentState;
}

export async function executeApprovedRecovery(planId, actorId, io) {
  const session = await mongoose.startSession();
  let result;
  try {
    await session.withTransaction(async () => {
      const plan = await RecoveryPlan.findOne({ _id: planId, status: "APPROVED" }).session(session);
      if (!plan) throw new ApiError(409, "Only an approved recovery plan can be executed", "PLAN_NOT_APPROVED");
      const scenario = await Simulation.findOne({ _id: plan.simulationId, isDemo: true }).session(session);
      if (!scenario) throw new ApiError(404, "Demo scenario not found", "SCENARIO_NOT_FOUND");
      const currentRevision = scenario.currentState.revision || 0;
      if (scenario.status !== "DISRUPTED" || currentRevision !== plan.sourceRevision) {
        throw new ApiError(409, "Scenario changed after this plan was created; investigate again before execution", "SCENARIO_REVISION_CHANGED");
      }
      const strategy = plan.strategies.find((candidate) => candidate.strategyId === plan.selectedStrategyId);
      if (!strategy || !strategy.feasible) throw new ApiError(409, "Approved strategy is unavailable", "APPROVED_STRATEGY_MISSING");

      const before = {
        revision: currentRevision,
        inventory: structuredClone(scenario.currentState.inventory),
        shipment: structuredClone(scenario.currentState.shipment)
      };
      const nextState = applyStrategyToState(scenario, strategy);
      nextState.shipment.recoveryPlanId = plan._id;
      scenario.currentState = nextState;
      scenario.workflowVersion = (scenario.workflowVersion || 0) + 1;
      scenario.markModified("currentState");
      scenario.status = "RECOVERED";
      await scenario.save({ session });

      plan.status = "EXECUTED";
      plan.executedBy = actorId;
      plan.executedAt = new Date();
      plan.explanation = { ...plan.explanation, approvalStatus: "EXECUTED" };
      await plan.save({ session });
      await AuditLog.create([{
        action: "RECOVERY_PLAN_EXECUTED",
        entityType: "RecoveryPlan",
        entityId: plan._id,
        actorId,
        before,
        after: {
          revision: nextState.revision,
          inventory: nextState.inventory,
          shipment: nextState.shipment,
          notifications: nextState.notifications.slice(-2)
        },
        details: { simulationId: scenario._id, strategyId: strategy.strategyId, isDemo: true }
      }], { session });
      result = { plan, scenario };
    });
  } finally {
    await session.endSession();
  }
  io?.to("operations").emit("recovery.plan.executed", {
    planId: result.plan._id,
    simulationId: result.scenario._id,
    isDemo: true,
    notifications: result.scenario.currentState.notifications.slice(-2)
  });
  io?.to(`simulation:${result.scenario._id}`).emit("simulation.updated", {
    simulationId: result.scenario._id,
    currentState: result.scenario.currentState,
    isDemo: true
  });
  return result;
}

export async function getRecoveryAuditHistory(simulationId) {
  const id = new mongoose.Types.ObjectId(simulationId);
  return AuditLog.find({
    $or: [
      { entityType: "Simulation", entityId: id },
      { "details.simulationId": id }
    ]
  })
    .sort({ createdAt: -1 }).limit(100).lean();
}
