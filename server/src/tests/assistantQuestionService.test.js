import test from "node:test";
import assert from "node:assert/strict";
import { classifyAssistantQuestion, getRouteObjective } from "../services/assistantQuestionService.js";

test("classifies supplier scorecard and route questions for Oscar", () => {
  assert.equal(classifyAssistantQuestion("Which suppliers have the best on-time reliability?"), "SUPPLIERS");
  assert.equal(classifyAssistantQuestion("Which suppliers had late deliveries?"), "SUPPLIERS");
  assert.equal(classifyAssistantQuestion("Compare routes for the most urgent active shipment"), "ROUTES");
  assert.equal(classifyAssistantQuestion("Investigate the missing shipment and compare recovery options"), "RECOVERY");
  assert.equal(classifyAssistantQuestion("status"), "STATUS");
  assert.equal(classifyAssistantQuestion("risk"), "RISK");
  assert.equal(classifyAssistantQuestion("What is the status of the delayed shipment?"), "STATUS");
  assert.equal(classifyAssistantQuestion("Is this shipment delayed?"), "RISK");
  assert.equal(classifyAssistantQuestion("Show delayed shipments"), "RISK");
  assert.equal(classifyAssistantQuestion("What needs restocking?"), "INVENTORY");
});

test("selects only the requested route objective", () => {
  assert.equal(getRouteObjective("Find the fastest route"), "FASTEST");
  assert.equal(getRouteObjective("Suggest a cheaper route"), "LOWEST_COST");
  assert.equal(getRouteObjective("Compare route options"), "BALANCED");
});
