import test from "node:test";
import assert from "node:assert/strict";
import Customer from "../models/Customer.js";

test("customer location is optional until coordinates are known", async () => {
  const customer = new Customer({
    customerCode: "CUS-TEST",
    name: "Test Customer",
    email: "customer@example.com"
  });

  await customer.validate();
  assert.equal(customer.location, undefined);
});

test("customer accepts a valid GeoJSON point", async () => {
  const customer = new Customer({
    customerCode: "CUS-TEST",
    name: "Test Customer",
    email: "customer@example.com",
    location: { type: "Point", coordinates: [-75.7, 41.4] }
  });

  await customer.validate();
  assert.deepEqual(customer.location.coordinates, [-75.7, 41.4]);
});
