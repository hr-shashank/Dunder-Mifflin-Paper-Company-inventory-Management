import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import User from "../models/User.js";
import Supplier from "../models/Supplier.js";
import Warehouse from "../models/Warehouse.js";
import Customer from "../models/Customer.js";
import InventoryItem from "../models/InventoryItem.js";
import Shipment from "../models/Shipment.js";
import ShipmentEvent from "../models/ShipmentEvent.js";
import Notification from "../models/Notification.js";

const scranton = [-75.6624, 41.4089];
const supplierData = [
  ["SUP-001", "Northeast Paper Mill", [-75.95, 41.32]],
  ["SUP-002", "Keystone Pulp & Paper", [-76.12, 41.62]],
  ["SUP-003", "Lackawanna Fiber Co.", [-75.48, 41.47]],
  ["SUP-004", "Allegheny Office Supply", [-77.18, 40.79]],
  ["SUP-005", "Susquehanna Paper Works", [-76.43, 41.05]],
  ["SUP-006", "Blue Ridge Paper Co.", [-77.436, 37.5407]],
  ["SUP-007", "Atlantic Pulp Partners", [-74.006, 40.7128]],
  ["SUP-008", "Chesapeake Paper Supply", [-76.6122, 39.2904]],
  ["SUP-009", "Finger Lakes Fibre", [-76.1474, 43.0481]],
  ["SUP-010", "Monongahela Mill", [-80.0, 40.44]]
];
const warehouseData = [
  ["WH-SCR", "Scranton Branch", "Scranton, PA", [-75.6624, 41.4089], "BRANCH"],
  ["WH-WIL", "Wilkes-Barre Distribution", "Wilkes-Barre, PA", [-75.8813, 41.2459], "DISTRIBUTION"],
  ["WH-ALB", "Albany Branch", "Albany, NY", [-73.7562, 42.6526], "BRANCH"],
  ["WH-PHI", "Philadelphia Branch", "Philadelphia, PA", [-75.1652, 39.9526], "BRANCH"],
  ["WH-NYC", "New York Branch", "New York, NY", [-73.9352, 40.7306], "BRANCH"],
  ["WH-BAL", "Baltimore Distribution", "Baltimore, MD", [-76.6122, 39.2904], "DISTRIBUTION"],
  ["WH-PIT", "Pittsburgh Branch", "Pittsburgh, PA", [-80.0, 40.44], "BRANCH"],
  ["WH-SYR", "Syracuse Branch", "Syracuse, NY", [-76.1474, 43.0481], "BRANCH"],
  ["WH-RIC", "Richmond Distribution", "Richmond, VA", [-77.436, 37.5407], "DISTRIBUTION"],
  ["WH-HAR", "Harrisburg Branch", "Harrisburg, PA", [-76.8867, 40.2732], "BRANCH"]
];
const customerNames = [
  "Penn Paper & Packaging", "Lakeview School District", "North Star Medical", "Keystone Print House",
  "Summit Legal Group", "Evergreen Learning", "Riverside Accounting", "Pine Street Books",
  "Commonwealth Office Park", "Bluebird Design Studio"
];
const products = ["A4 Copy Paper", "Letter Copy Paper", "Recycled Letter Paper", "Legal Paper", "Card Stock"];
const inventoryData = [
  ["INV-SCR-A4", "A4 Copy Paper", "WH-SCR", "SUP-001", "reams", 240, 40, 8, 80],
  ["INV-SCR-LETTER", "Letter Copy Paper", "WH-SCR", "SUP-002", "reams", 1500, 45, 6, 150],
  ["INV-WIL-RECYCLED", "Recycled Letter Paper", "WH-WIL", "SUP-003", "reams", 180, 20, 7, 40],
  ["INV-ALB-LEGAL", "Legal Paper", "WH-ALB", "SUP-003", "reams", 95, 15, 10, 45],
  ["INV-PHI-CARD", "Card Stock", "WH-PHI", "SUP-004", "packs", 500, 10, 5, 40],
  ["INV-NYC-A4", "A4 Copy Paper", "WH-NYC", "SUP-006", "reams", 420, 30, 7, 90],
  ["INV-BAL-LETTER", "Letter Copy Paper", "WH-BAL", "SUP-007", "reams", 290, 35, 8, 90],
  ["INV-PIT-RECYCLED", "Recycled Letter Paper", "WH-PIT", "SUP-008", "reams", 250, 20, 6, 70],
  ["INV-SYR-LEGAL", "Legal Paper", "WH-SYR", "SUP-009", "reams", 160, 18, 9, 65],
  ["INV-RIC-CARD", "Card Stock", "WH-RIC", "SUP-010", "packs", 90, 10, 5, 20]
];
const statuses = [
  "CREATED", "PICKED_UP", "PICKED_UP", "IN_TRANSIT", "IN_TRANSIT", "IN_TRANSIT", "IN_TRANSIT",
  "IN_TRANSIT", "IN_TRANSIT", "IN_TRANSIT", "OUT_FOR_DELIVERY", "OUT_FOR_DELIVERY",
  "OUT_FOR_DELIVERY", "OUT_FOR_DELIVERY", "CREATED", "DELIVERED", "DELIVERED", "DELIVERED",
  "DELIVERED", "DELIVERED", "CREATED", "PICKED_UP", "IN_TRANSIT", "IN_TRANSIT",
  "OUT_FOR_DELIVERY", "DELIVERED", "DELIVERED", "CREATED", "IN_TRANSIT", "DELIVERED",
  "IN_TRANSIT", "OUT_FOR_DELIVERY", "PICKED_UP", "DELIVERED", "IN_TRANSIT",
  "OUT_FOR_DELIVERY", "DELIVERED", "IN_TRANSIT", "PICKED_UP", "DELIVERED",
  "IN_TRANSIT", "IN_TRANSIT"
];
const statusPath = ["CREATED", "PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY", "DELIVERED"];

function routeBetween(from, to) {
  const midpoint = [(from[0] + to[0]) / 2 + 0.03, (from[1] + to[1]) / 2 - 0.015];
  return [from, midpoint, to].map(([longitude, latitude]) => ({
    type: "Point",
    coordinates: [longitude, latitude]
  }));
}

await mongoose.connect(env.MONGODB_URI);

try {
  const suppliers = [];
  for (const [supplierCode, name, coordinates] of supplierData) {
    suppliers.push(await Supplier.findOneAndUpdate(
      { supplierCode },
      {
        $setOnInsert: {
          name,
          address: `${name}, Pennsylvania`,
          contactInformation: "operations@dundermifflin.local",
          location: { type: "Point", coordinates },
          operationalStatus: "ACTIVE"
        }
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    ));
  }

  const warehouses = [];
  for (const [warehouseCode, name, address, coordinates, warehouseType] of warehouseData) {
    warehouses.push(await Warehouse.findOneAndUpdate(
      { warehouseCode },
      {
        $setOnInsert: {
          name,
          address,
          location: { type: "Point", coordinates },
          warehouseType,
          operationalStatus: "ACTIVE"
        }
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    ));
  }

  const warehousesByCode = new Map(warehouses.map((warehouse) => [warehouse.warehouseCode, warehouse]));
  const suppliersByCode = new Map(suppliers.map((supplier) => [supplier.supplierCode, supplier]));
  for (const [itemCode, productName, warehouseCode, supplierCode, unit, quantityOnHand, averageDailyDemand, supplierLeadTimeDays, safetyStock] of inventoryData) {
    const warehouse = warehousesByCode.get(warehouseCode);
    const supplier = suppliersByCode.get(supplierCode);
    if (!warehouse || !supplier) {
      throw new Error(`Cannot seed ${itemCode}: warehouse or supplier reference is missing`);
    }

    await InventoryItem.findOneAndUpdate(
      { itemCode },
      {
        $setOnInsert: {
          itemCode,
          productName,
          warehouseId: warehouse._id,
          supplierId: supplier._id,
          unit,
          quantityOnHand,
          averageDailyDemand,
          supplierLeadTimeDays,
          safetyStock
        }
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
  }

  const customers = [];
  for (let index = 0; index < customerNames.length; index += 1) {
    const customerCode = `CUS-${String(index + 1).padStart(3, "0")}`;
    customers.push(await Customer.findOneAndUpdate(
      { customerCode },
      {
        $setOnInsert: {
          name: customerNames[index],
          email: `orders+${index + 1}@dundermifflin.local`,
          contactInformation: "555-0100",
          deliveryAddress: `${100 + index} Main Street, Pennsylvania`,
          location: { type: "Point", coordinates: scranton }
        }
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    ));
  }

  const adminPasswordHash = await bcrypt.hash(env.SEED_ADMIN_PASSWORD, 12);
  await User.findOneAndUpdate(
    { email: env.SEED_ADMIN_EMAIL.toLowerCase() },
    {
      $setOnInsert: {
        fullName: "Michael Scott",
        email: env.SEED_ADMIN_EMAIL.toLowerCase(),
        passwordHash: adminPasswordHash,
        role: "ADMIN",
        isActive: true
      }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  const logisticsPasswordHash = await bcrypt.hash("Logistics123!", 12);
  const logisticsUser = await User.findOneAndUpdate(
    { email: "dwight@dundermifflin.local" },
    {
      $setOnInsert: {
        fullName: "Dwight Schrute",
        email: "dwight@dundermifflin.local",
        passwordHash: logisticsPasswordHash,
        role: "LOGISTICS_MANAGER",
        isActive: true
      }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  const driverPasswordHash = await bcrypt.hash("Driver12345!", 12);
  const driver = await User.findOneAndUpdate(
    { email: "driver@dundermifflin.local" },
    {
      $setOnInsert: {
        fullName: "Delivery Driver",
        email: "driver@dundermifflin.local",
        passwordHash: driverPasswordHash,
        role: "DRIVER",
        isActive: true
      }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );
  const customerPasswordHash = await bcrypt.hash("Customer12345!", 12);
  await User.findOneAndUpdate(
    { email: "customer@dundermifflin.local" },
    {
      $setOnInsert: {
        fullName: customers[0].name,
        email: "customer@dundermifflin.local",
        passwordHash: customerPasswordHash,
        role: "CUSTOMER",
        customerId: customers[0]._id,
        isActive: true
      }
    },
    { upsert: true, new: true, setDefaultsOnInsert: true }
  );

  const extraDemoUsers = [
    { fullName: "Kevin Malone", email: "warehouse.manager@dundermifflin.local", role: "WAREHOUSE_MANAGER" },
    { fullName: "Pam Beesly", email: "pam.beesly@dundermifflin.local", role: "LOGISTICS_MANAGER" },
    { fullName: "Stanley Hudson", email: "stanley.hudson@dundermifflin.local", role: "DRIVER" },
    { fullName: "Phyllis Vance", email: "phyllis.vance@dundermifflin.local", role: "DRIVER" },
    { fullName: "Angela Martin", email: "angela.martin@dundermifflin.local", role: "CUSTOMER", customerIndex: 1 },
    { fullName: "Oscar Martinez", email: "oscar.martinez@dundermifflin.local", role: "CUSTOMER", customerIndex: 2 },
    { fullName: "Kelly Kapoor", email: "kelly.kapoor@dundermifflin.local", role: "CUSTOMER", customerIndex: 3 },
    { fullName: "Creed Bratton", email: "creed.bratton@dundermifflin.local", role: "WAREHOUSE_MANAGER" }
  ];
  const extraDemoPasswordHash = await bcrypt.hash("DemoUser12345!", 12);
  for (const demoUser of extraDemoUsers) {
    const userValues = {
      fullName: demoUser.fullName,
      email: demoUser.email,
      passwordHash: extraDemoPasswordHash,
      role: demoUser.role,
      isActive: true
    };
    if (Number.isInteger(demoUser.customerIndex)) {
      userValues.customerId = customers[demoUser.customerIndex]._id;
    }

    await User.findOneAndUpdate(
      { email: demoUser.email },
      { $setOnInsert: userValues },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }

  const year = new Date().getUTCFullYear();
  const seededShipments = [];
  for (let index = 0; index < statuses.length; index += 1) {
    const trackingId = `DM-SHP-${year}-${String(index + 1).padStart(4, "0")}`;
    const status = statuses[index];
    const destinationWarehouse = warehouses[(index + 1) % warehouses.length];
    const route = routeBetween(
      warehouses[0].location.coordinates,
      destinationWarehouse.location.coordinates
    );
    const delivered = status === "DELIVERED";
    const stale = index === 7 || index === 30;
    const delayed = index === 8 || index === 31 || index === 41;
    const simulationBehavior = stale ? "REPORTING_OUTAGE" : delayed ? "DELAY_PRONE" : "NORMAL";
    const baseTime = new Date(Date.now() - (statuses.length - index) * 90 * 60_000);
    const routeIndex = delivered || status === "OUT_FOR_DELIVERY"
      ? route.length - 1
      : status === "IN_TRANSIT"
        ? 1
        : 0;
    const deliveredAt = delivered ? new Date(baseTime.getTime() + 40 * 60_000) : null;
    const expectedDeliveryAt = delayed
      ? new Date(Date.now() - 15 * 60_000)
      : new Date(Date.now() + (index + 2) * 60 * 60_000);

    const shipment = await Shipment.findOneAndUpdate(
      { trackingId },
      {
        $setOnInsert: {
          trackingId,
          orderReference: `ORD-${String(index + 1).padStart(5, "0")}`,
          customerId: customers[index % customers.length]._id,
          supplierId: suppliers[index % suppliers.length]._id,
          originWarehouseId: warehouses[0]._id,
          destinationWarehouseId: destinationWarehouse._id,
          productName: products[index % products.length],
          productCategory: index % 2 ? "Office Paper" : "Copy Paper",
          quantity: 120 + index * 20,
          assignedVehicle: `DM-VAN-${String(index % 5 + 1).padStart(2, "0")}`,
          assignedDriver: index % 3 === 0 ? driver._id : null,
          currentStatus: status,
          trackingHealth: stale ? "STALE" : "FRESH",
          currentLocation: route[routeIndex],
          route,
          routeIndex,
          expectedDeliveryAt,
          actualDeliveryAt: deliveredAt,
          lastLocationUpdate: stale ? new Date(Date.now() - 11 * 60_000) : new Date(),
          trackingSource: "SIMULATOR",
          simulationSessionId: null,
          isDemo: true,
          simulationBehavior
        }
      },
      { new: true, upsert: true, setDefaultsOnInsert: true }
    );
    seededShipments.push(shipment);

    const existingEvents = await ShipmentEvent.countDocuments({ shipmentId: shipment._id });
    if (existingEvents === 0) {
      const currentIndex = statusPath.indexOf(status);
      const visitedStatuses = statusPath.slice(0, currentIndex + 1);
      const eventRouteIndexes = { CREATED: 0, PICKED_UP: 0, IN_TRANSIT: 1, OUT_FOR_DELIVERY: 2, DELIVERED: 2 };
      const events = visitedStatuses.map((eventStatus, eventIndex) => ({
        eventId: `${trackingId}:seed:${eventIndex}`,
        shipmentId: shipment._id,
        eventType: eventIndex === 0 ? "SHIPMENT_CREATED" : "STATUS_UPDATE",
        previousStatus: eventIndex ? visitedStatuses[eventIndex - 1] : null,
        newStatus: eventStatus,
        location: route[Math.min(eventRouteIndexes[eventStatus], route.length - 1)],
        eventTimestamp: new Date(baseTime.getTime() + eventIndex * 12 * 60_000),
        eventDescription: eventIndex === 0 ? "Demo shipment created" : `Shipment marked ${eventStatus.replaceAll("_", " ").toLowerCase()}`,
        eventSource: "SYSTEM",
        metadata: { demo: true }
      }));
      await ShipmentEvent.insertMany(events);
    }
  }

  const notificationData = [
    [8, "DELAYED", "WARNING", "Demo delay: verify the carrier's updated delivery estimate."],
    [7, "STALE_TRACKING", "CRITICAL", "Demo tracking report is stale; check the last known location."],
    [15, "DELIVERED", "INFO", "Demo delivery confirmed; close the customer follow-up."],
    [16, "DELIVERED", "INFO", "Demo delivery confirmed; review proof of delivery."],
    [17, "DELIVERED", "INFO", "Demo delivery confirmed; notify the receiving contact."],
    [18, "DELIVERED", "INFO", "Demo delivery confirmed; verify the received quantity."],
    [19, "DELIVERED", "INFO", "Demo delivery confirmed; archive the order documents."],
    [25, "DELIVERED", "INFO", "Demo delivery confirmed; follow up on customer satisfaction."],
    [3, "DISCREPANCY", "WARNING", "Demo quantity discrepancy; verify the shipment manifest."],
    [9, "DISCREPANCY", "WARNING", "Demo order reference discrepancy; review the source order."]
  ];
  for (let index = 0; index < notificationData.length; index += 1) {
    const [shipmentIndex, alertType, severity, message] = notificationData[index];
    const shipment = seededShipments[shipmentIndex];
    const deduplicationKey = `DEMO-${year}-ALERT-${String(index + 1).padStart(2, "0")}`;
    if (!shipment) throw new Error(`Cannot seed ${deduplicationKey}: shipment reference is missing`);

    await Notification.findOneAndUpdate(
      { deduplicationKey },
      {
        $setOnInsert: {
          shipmentId: shipment._id,
          recipientId: null,
          alertType,
          severity,
          message,
          deduplicationKey
        }
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
  }

  const collectionCounts = await Promise.all([
    User.countDocuments(),
    Supplier.countDocuments(),
    Warehouse.countDocuments(),
    Customer.countDocuments(),
    InventoryItem.countDocuments(),
    Shipment.countDocuments(),
    ShipmentEvent.countDocuments(),
    Notification.countDocuments()
  ]);
  const collectionNames = ["users", "suppliers", "warehouses", "customers", "inventory", "shipments", "shipment events", "notifications"];
  for (let index = 0; index < collectionCounts.length; index += 1) {
    console.info(`${collectionNames[index]}: ${collectionCounts[index]}`);
  }
  const belowMinimum = collectionNames.filter((_name, index) => collectionCounts[index] < 10);
  if (belowMinimum.length) {
    throw new Error(`Seed verification failed; fewer than 10 records in: ${belowMinimum.join(", ")}`);
  }

  console.info(`Seeded demo data. Admin login: ${env.SEED_ADMIN_EMAIL}`);
  console.info(`Seeded demo inventory: ${inventoryData.length} stock records`);
  console.info("Logistics login: dwight@dundermifflin.local / Logistics123!");
  console.info("Driver login: driver@dundermifflin.local / Driver12345!");
  console.info("Customer login: customer@dundermifflin.local / Customer12345!");
} finally {
  await mongoose.disconnect();
}
