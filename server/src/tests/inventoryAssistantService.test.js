import test from "node:test";
import assert from "node:assert/strict";
import { createInventoryReply, forecastInventoryItem, summarizeInventory } from "../services/inventoryAssistantService.js";

const now = new Date("2026-01-01T00:00:00.000Z");

test("forecast flags stock that will run out before supplier lead time", () => {
  const forecast = forecastInventoryItem({
    itemCode: "INV-A4",
    productName: "A4 Copy Paper",
    unit: "reams",
    quantityOnHand: 240,
    averageDailyDemand: 40,
    supplierLeadTimeDays: 8,
    safetyStock: 80
  }, now);

  assert.equal(forecast.status, "CRITICAL");
  assert.equal(forecast.daysUntilStockout, 6);
  assert.equal(forecast.recommendedOrderQuantity, 720);
  assert.equal(forecast.estimatedStockoutDate, "2026-01-07T00:00:00.000Z");
});

test("forecast recommends reorder at the reorder point without marking it critical", () => {
  const forecast = forecastInventoryItem({
    itemCode: "INV-REC",
    productName: "Recycled Paper",
    unit: "reams",
    quantityOnHand: 180,
    averageDailyDemand: 20,
    supplierLeadTimeDays: 7,
    safetyStock: 40
  }, now);

  assert.equal(forecast.status, "REORDER");
  assert.equal(forecast.daysUntilStockout, 9);
  assert.equal(forecast.recommendedOrderQuantity, 280);
});

test("assistant returns actionable stock risks and handles healthy inventory", () => {
  const critical = forecastInventoryItem({
    itemCode: "INV-A4",
    productName: "A4 Copy Paper",
    warehouseId: { name: "Scranton Branch" },
    supplierId: { name: "Northeast Paper Mill" },
    unit: "reams",
    quantityOnHand: 240,
    averageDailyDemand: 40,
    supplierLeadTimeDays: 8,
    safetyStock: 80
  }, now);
  const response = createInventoryReply("What should I restock?", [critical]);

  assert.match(response.reply, /1 item needs attention/);
  assert.equal(response.recommendations[0].itemCode, "INV-A4");
  assert.match(summarizeInventory([{
    ...critical,
    status: "HEALTHY"
  }]), /above their reorder points/);
});

test("assistant identifies the earliest projected stockout", () => {
  const later = forecastInventoryItem({
    itemCode: "INV-LATER",
    productName: "Recycled Paper",
    warehouseId: { name: "Wilkes-Barre" },
    unit: "reams",
    quantityOnHand: 180,
    averageDailyDemand: 20,
    supplierLeadTimeDays: 7,
    safetyStock: 40
  }, now);
  const sooner = forecastInventoryItem({
    itemCode: "INV-SOONER",
    productName: "A4 Copy Paper",
    warehouseId: { name: "Scranton" },
    unit: "reams",
    quantityOnHand: 120,
    averageDailyDemand: 40,
    supplierLeadTimeDays: 8,
    safetyStock: 80
  }, now);
  const response = createInventoryReply("Which item may run out first?", [later, sooner]);

  assert.equal(response.items[0].itemCode, "INV-SOONER");
  assert.match(response.reply, /A4 Copy Paper.*3 days/);
});

test("assistant matches partial product and warehouse names for stock questions", () => {
  const scranton = forecastInventoryItem({
    itemCode: "INV-SCR-A4",
    productName: "A4 Copy Paper",
    warehouseId: { name: "Scranton Branch" },
    unit: "reams",
    quantityOnHand: 240,
    averageDailyDemand: 40,
    supplierLeadTimeDays: 8,
    safetyStock: 80
  }, now);
  const albany = forecastInventoryItem({
    itemCode: "INV-ALB-A4",
    productName: "A4 Copy Paper",
    warehouseId: { name: "Albany Branch" },
    unit: "reams",
    quantityOnHand: 600,
    averageDailyDemand: 30,
    supplierLeadTimeDays: 5,
    safetyStock: 80
  }, now);

  const response = createInventoryReply("How many A4 reams do we have in Scranton?", [scranton, albany]);
  const reorderResponse = createInventoryReply("How much to order for A4 in Scranton?", [scranton, albany]);

  assert.deepEqual(response.items.map((item) => item.itemCode), ["INV-SCR-A4"]);
  assert.match(response.reply, /240 reams on hand/);
  assert.match(reorderResponse.reply, /recommend ordering 720 reams/);
});

test("assistant gives different scoped responses for inventory intents", () => {
  const critical = forecastInventoryItem({
    itemCode: "INV-SCR-A4",
    productName: "A4 Copy Paper",
    warehouseId: { name: "Scranton Branch" },
    unit: "reams",
    quantityOnHand: 240,
    averageDailyDemand: 40,
    supplierLeadTimeDays: 8,
    safetyStock: 80
  }, now);
  const healthy = forecastInventoryItem({
    itemCode: "INV-WIL-RECYCLED",
    productName: "Recycled Letter Paper",
    warehouseId: { name: "Wilkes-Barre Distribution" },
    unit: "reams",
    quantityOnHand: 500,
    averageDailyDemand: 10,
    supplierLeadTimeDays: 7,
    safetyStock: 20
  }, now);
  const inventory = [critical, healthy];

  const restockResponse = createInventoryReply("What needs restocking?", inventory);
  const overviewResponse = createInventoryReply("Show all inventory", inventory);

  assert.deepEqual(restockResponse.items.map((item) => item.itemCode), ["INV-SCR-A4"]);
  assert.match(restockResponse.reply, /1 item needs attention/);
  assert.equal(overviewResponse.items.length, 2);
  assert.match(overviewResponse.reply, /stock overview for 2 tracked items/);
});

test("assistant does not return stock risks for an unrelated question", () => {
  const inventory = [{
    itemCode: "INV-A4",
    productName: "A4 Copy Paper",
    warehouse: "Scranton Branch",
    status: "CRITICAL",
    quantityOnHand: 240,
    daysUntilStockout: 6,
    supplierLeadTimeDays: 8,
    unit: "reams",
    reorderPoint: 400,
    recommendedOrderQuantity: 720
  }];
  const response = createInventoryReply("What is the weather today?", inventory);
  const unknownLocation = createInventoryReply("Show me stock at Paris", inventory);

  assert.deepEqual(response.items, []);
  assert.match(response.reply, /couldn’t match.*weather/i);
  assert.deepEqual(unknownLocation.items, []);
  assert.match(unknownLocation.reply, /couldn’t match.*Paris/i);
});
