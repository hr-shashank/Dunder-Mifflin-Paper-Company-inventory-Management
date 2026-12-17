import test from "node:test";
import assert from "node:assert/strict";
import app from "../app.js";

test("health endpoint reports service status and shipment routes require authentication", async (context) => {
  const server = app.listen(0);
  context.after(() => {
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });

  await new Promise((resolve) => server.once("listening", resolve));
  const address = server.address();
  const healthResponse = await fetch(`http://127.0.0.1:${address.port}/health`);
  assert.equal(healthResponse.status, 200);
  assert.deepEqual(await healthResponse.json(), {
    success: true,
    data: { status: "ok", service: "shipment-tracker" }
  });

  const shipmentsResponse = await fetch(`http://127.0.0.1:${address.port}/api/v1/shipments`);
  assert.equal(shipmentsResponse.status, 401);
  const body = await shipmentsResponse.json();
  assert.equal(body.error.code, "AUTH_REQUIRED");
});
