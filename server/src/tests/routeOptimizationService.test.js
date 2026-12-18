import test from "node:test";
import assert from "node:assert/strict";
import { chooseRecommendedRoute } from "../services/routeOptimizationService.js";

const alternatives = [
  { optionId: "short", kind: "ALTERNATIVE", navigable: true, distanceKm: 20, travelTimeHours: 1.2, estimatedCost: 15 },
  { optionId: "fast", kind: "ALTERNATIVE", navigable: true, distanceKm: 28, travelTimeHours: 0.8, estimatedCost: 22 },
  { optionId: "cheap", kind: "ALTERNATIVE", navigable: true, distanceKm: 24, travelTimeHours: 1, estimatedCost: 10 },
  { optionId: "balanced", kind: "ALTERNATIVE", navigable: true, distanceKm: 21, travelTimeHours: 0.9, estimatedCost: 17 }
];

test("route objectives choose fastest and lowest-cost feasible route options", () => {
  assert.equal(chooseRecommendedRoute(alternatives, "FASTEST").optionId, "fast");
  assert.equal(chooseRecommendedRoute(alternatives, "LOWEST_COST").optionId, "cheap");
});

test("balanced route objective weighs cost and time when available, otherwise distance and time", () => {
  const options = [
    ...alternatives,
    { optionId: "reference", kind: "REFERENCE", navigable: false, distanceKm: 1, travelTimeHours: 0.01 }
  ];

  assert.equal(chooseRecommendedRoute(options, "BALANCED").optionId, "cheap");
  assert.equal(chooseRecommendedRoute(
    alternatives.map((option) => ({ ...option, estimatedCost: null })),
    "BALANCED"
  ).optionId, "balanced");
  assert.equal(chooseRecommendedRoute(options.filter((option) => option.kind === "REFERENCE"), "FASTEST"), null);
});
