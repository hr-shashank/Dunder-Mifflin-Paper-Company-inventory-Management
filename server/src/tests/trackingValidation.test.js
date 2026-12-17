import test from "node:test";
import assert from "node:assert/strict";
import { eventSchema } from "../validators/tracking.js";
import Customer from "../models/Customer.js";

const validLocationEvent = {
  eventId: "EVT-TEST-1",
  trackingId: "DM-SHP-2026-TEST",
  eventType: "LOCATION_UPDATE",
  location: { latitude: 41.4089, longitude: -75.6624 },
  source: "SIMULATOR",
  timestamp: new Date(Date.now() - 1000).toISOString(),
  description: "Test movement update"
};

test("tracking event validation accepts valid coordinates and UTC timestamps", () => {
  assert.equal(eventSchema.safeParse(validLocationEvent).success, true);
});

test("tracking event validation requires a location for location updates", () => {
  const { location: _location, ...missingLocation } = validLocationEvent;
  const result = eventSchema.safeParse(missingLocation);
  assert.equal(result.success, false);
  assert.equal(result.error.issues[0].path[0], "location");
});

test("location-only events cannot change lifecycle status", () => {
  const result = eventSchema.safeParse({ ...validLocationEvent, status: "DELIVERED" });
  assert.equal(result.success, false);
  assert.equal(result.error.issues.some((issue) => issue.path[0] === "status"), true);
});

test("customer accounts can exist before a delivery address is assigned", async () => {
  const customer = new Customer({
    customerCode: "CUS-TEST",
    name: "Test Customer",
    email: "customer@example.test"
  });
  await assert.doesNotReject(customer.validate());
});
