import test from "node:test";
import assert from "node:assert/strict";
import jwt from "jsonwebtoken";
import app from "../app.js";
import { env } from "../config/env.js";
import User from "../models/User.js";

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

  const scorecardResponse = await fetch(`http://127.0.0.1:${address.port}/api/v1/suppliers/scorecard`);
  assert.equal(scorecardResponse.status, 401);
  assert.equal((await scorecardResponse.json()).error.code, "AUTH_REQUIRED");

  const whatsappResponse = await fetch(`http://127.0.0.1:${address.port}/api/v1/whatsapp/status`);
  assert.equal(whatsappResponse.status, 401);
  assert.equal((await whatsappResponse.json()).error.code, "AUTH_REQUIRED");

  const riskResponse = await fetch(`http://127.0.0.1:${address.port}/api/v1/risk/shipments`);
  assert.equal(riskResponse.status, 401);
  assert.equal((await riskResponse.json()).error.code, "AUTH_REQUIRED");

  const routeResponse = await fetch(`http://127.0.0.1:${address.port}/api/v1/routes/shipments/507f1f77bcf86cd799439011/optimize`);
  assert.equal(routeResponse.status, 401);
  assert.equal((await routeResponse.json()).error.code, "AUTH_REQUIRED");

  const demoResponse = await fetch(`http://127.0.0.1:${address.port}/api/v1/digital-twin/urgent-order`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}"
  });
  assert.equal(demoResponse.status, 401);
  assert.equal((await demoResponse.json()).error.code, "AUTH_REQUIRED");

  const recoveryResponse = await fetch(`http://127.0.0.1:${address.port}/api/v1/recovery/plans`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: "{}"
  });
  assert.equal(recoveryResponse.status, 401);
  assert.equal((await recoveryResponse.json()).error.code, "AUTH_REQUIRED");
});

test("recovery approval and execution reject authenticated non-admins", async (context) => {
  const originalFindById = User.findById;
  const userId = "507f1f77bcf86cd799439011";
  let role = "LOGISTICS_MANAGER";
  User.findById = async () => ({ _id: userId, role, isActive: true });

  const server = app.listen(0);
  context.after(() => {
    User.findById = originalFindById;
    server.closeAllConnections();
    return new Promise((resolve) => server.close(resolve));
  });

  await new Promise((resolve) => server.once("listening", resolve));
  const token = jwt.sign({ sub: userId }, env.JWT_SECRET);
  const apiUrl = `http://127.0.0.1:${server.address().port}/api/v1`;
  const baseUrl = `${apiUrl}/recovery/plans/507f1f77bcf86cd799439012`;
  const headers = {
    authorization: `Bearer ${token}`,
    "content-type": "application/json"
  };
  for (role of ["LOGISTICS_MANAGER", "WAREHOUSE_MANAGER"]) {
    const approvalResponse = await fetch(`${baseUrl}/approve`, {
      method: "POST",
      headers,
      body: JSON.stringify({ strategyId: "transfer-available-stock" })
    });
    const executionResponse = await fetch(`${baseUrl}/execute`, { method: "POST", headers });

    assert.equal(approvalResponse.status, 403);
    assert.equal((await approvalResponse.json()).error.code, "FORBIDDEN");
    assert.equal(executionResponse.status, 403);
    assert.equal((await executionResponse.json()).error.code, "FORBIDDEN");

    const whatsappStatusResponse = await fetch(`${apiUrl}/whatsapp/status`, { headers });
    const whatsappTestResponse = await fetch(`${apiUrl}/whatsapp/test`, { method: "POST", headers });
    const whatsappSendResponse = await fetch(`${apiUrl}/whatsapp/send`, {
      method: "POST",
      headers,
      body: JSON.stringify({ message: "Must not send" })
    });
    for (const response of [whatsappStatusResponse, whatsappTestResponse, whatsappSendResponse]) {
      assert.equal(response.status, 403);
      assert.equal((await response.json()).error.code, "FORBIDDEN");
    }
  }
  const routeResponse = await fetch(`${apiUrl}/routes/shipments/507f1f77bcf86cd799439012/optimize`, { headers });
  assert.equal(routeResponse.status, 403);
  assert.equal((await routeResponse.json()).error.code, "FORBIDDEN");
});
