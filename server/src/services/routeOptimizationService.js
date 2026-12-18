import Shipment from "../models/Shipment.js";
import User from "../models/User.js";
import Warehouse from "../models/Warehouse.js";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";
import { estimateLocalRoute, haversineDistanceKm } from "./routeOptimizer.js";

const HOUR_MS = 60 * 60 * 1000;
const EN_ROUTE_STATUSES = new Set(["PICKED_UP", "IN_TRANSIT", "OUT_FOR_DELIVERY"]);

function pointCoordinates(point) {
  const coordinates = point?.coordinates;
  return Array.isArray(coordinates)
    && coordinates.length === 2
    && coordinates.every(Number.isFinite)
    && Math.abs(coordinates[0]) <= 180
    && Math.abs(coordinates[1]) <= 90
    ? coordinates
    : null;
}

function samePoint(left, right) {
  return left && right
    && Math.abs(left[0] - right[0]) < 0.0001
    && Math.abs(left[1] - right[1]) < 0.0001;
}

function routeDistanceKm(points) {
  return points.slice(1).reduce((distance, point, index) => {
    const segment = haversineDistanceKm(points[index], point);
    return distance + (segment || 0);
  }, 0);
}

function localRouteGeometry(points) {
  return points.map(([longitude, latitude]) => [latitude, longitude]);
}

function currentRouteOption(shipment, origin) {
  const route = (shipment.route || [])
    .map(pointCoordinates)
    .filter(Boolean)
    .slice(Math.min(shipment.routeIndex || 0, Math.max((shipment.route || []).length - 1, 0)));
  if (origin && !samePoint(origin, route[0])) route.unshift(origin);
  if (route.length < 2) return null;

  const remainingEtaHours = (new Date(shipment.expectedDeliveryAt).getTime() - Date.now()) / HOUR_MS;
  const distanceKm = Math.round(routeDistanceKm(route) * 10) / 10;
  return {
    optionId: "current-route",
    label: "Current planned route",
    kind: "CURRENT",
    source: "RECORDED_ROUTE",
    distanceKm,
    travelTimeHours: Number.isFinite(remainingEtaHours) && remainingEtaHours > 0
      ? Math.round(remainingEtaHours * 10) / 10
      : null,
    estimatedCost: env.ROUTE_COST_PER_KM
      ? Math.round(distanceKm * env.ROUTE_COST_PER_KM * 100) / 100
      : null,
    geometry: localRouteGeometry(route),
    navigable: true
  };
}

export function chooseRecommendedRoute(options, objective) {
  const candidates = options.filter((option) => option.kind === "ALTERNATIVE" && option.navigable);
  if (!candidates.length) return null;

  const routeCostAvailable = candidates.every((option) => Number.isFinite(option.estimatedCost));
  const comparisonBasis = objective === "LOWEST_COST" && routeCostAvailable
    ? "estimatedCost"
    : objective === "FASTEST"
      ? "travelTimeHours"
      : "distanceKm";
  const validCandidates = candidates.filter((option) => Number.isFinite(option[comparisonBasis]));
  if (!validCandidates.length) return null;

  if (objective === "BALANCED" && validCandidates.length > 1) {
    const primaryMetric = routeCostAvailable ? "estimatedCost" : "distanceKm";
    const maxPrimary = Math.max(...validCandidates.map((option) => option[primaryMetric]), 0);
    const maxTime = Math.max(...validCandidates.map((option) => option.travelTimeHours), 0);
    return validCandidates.slice().sort((left, right) => {
      const leftScore = (maxPrimary ? left[primaryMetric] / maxPrimary : 0)
        + (maxTime ? left.travelTimeHours / maxTime : 0);
      const rightScore = (maxPrimary ? right[primaryMetric] / maxPrimary : 0)
        + (maxTime ? right.travelTimeHours / maxTime : 0);
      return leftScore - rightScore || left[primaryMetric] - right[primaryMetric];
    })[0];
  }

  return validCandidates.slice().sort((left, right) => (
    left[comparisonBasis] - right[comparisonBasis]
      || left.distanceKm - right.distanceKm
  ))[0];
}

async function getOsrmAlternatives(origin, destination) {
  const baseUrl = env.OSRM_BASE_URL.replace(/\/+$/, "");
  const coordinates = `${origin.join(",")};${destination.join(",")}`;
  const url = `${baseUrl}/route/v1/driving/${coordinates}?alternatives=3&overview=full&geometries=geojson&steps=false`;
  let response;
  try {
    response = await fetch(url, { signal: AbortSignal.timeout(8000) });
  } catch {
    throw new ApiError(502, "Configured routing service is unavailable", "ROUTING_SERVICE_UNAVAILABLE");
  }
  if (!response.ok) {
    throw new ApiError(502, `Configured routing service returned ${response.status}`, "ROUTING_SERVICE_FAILED");
  }

  const result = await response.json();
  if (result.code !== "Ok" || !Array.isArray(result.routes)) {
    throw new ApiError(502, "Configured routing service could not find a route for this shipment", "ROUTE_NOT_FOUND");
  }
  return result.routes;
}

function localReferenceOption(origin, destination) {
  const estimate = estimateLocalRoute(origin, destination, { roadFactor: 1 });
  if (!estimate) return null;
  return {
    optionId: "local-distance-reference",
    label: "Straight-line distance reference",
    kind: "REFERENCE",
    source: estimate.method,
    distanceKm: estimate.directDistanceKm,
    travelTimeHours: estimate.estimatedHours,
    estimatedCost: env.ROUTE_COST_PER_KM
      ? Math.round(estimate.estimatedRoadDistanceKm * env.ROUTE_COST_PER_KM * 100) / 100
      : null,
    geometry: [[origin[1], origin[0]], [destination[1], destination[0]]],
    navigable: false
  };
}

export async function getShipmentRouteOptimization(shipmentId, objective = "BALANCED") {
  const shipment = await Shipment.findById(shipmentId)
    .populate({ path: "originWarehouseId", model: Warehouse, select: "name warehouseCode location" })
    .populate({ path: "destinationWarehouseId", model: Warehouse, select: "name warehouseCode location" })
    .populate({ path: "assignedDriver", model: User, select: "fullName" });
  if (!shipment) throw new ApiError(404, "Shipment not found", "SHIPMENT_NOT_FOUND");
  if (shipment.currentStatus === "DELIVERED") {
    throw new ApiError(409, "Delivered shipments do not need route optimization", "SHIPMENT_ALREADY_DELIVERED");
  }

  const origin = EN_ROUTE_STATUSES.has(shipment.currentStatus)
    ? pointCoordinates(shipment.currentLocation) || pointCoordinates(shipment.originWarehouseId?.location)
    : pointCoordinates(shipment.originWarehouseId?.location);
  const destination = pointCoordinates(shipment.destinationWarehouseId?.location);
  if (!origin || !destination) {
    throw new ApiError(409, "Shipment origin and destination coordinates are required", "ROUTE_COORDINATES_MISSING");
  }

  const options = [];
  const existingRoute = currentRouteOption(shipment, origin);
  if (existingRoute) options.push(existingRoute);

  let routeSource = "LOCAL_DISTANCE_ESTIMATE";
  if (env.OSRM_BASE_URL) {
    const routes = await getOsrmAlternatives(origin, destination);
    routeSource = "OSRM";
    routes.forEach((route, index) => {
      const routeCoordinates = route?.geometry?.coordinates;
      if (!Array.isArray(routeCoordinates) || routeCoordinates.length < 2
        || !route || typeof route !== "object"
        || !Number.isFinite(route.distance) || route.distance < 0
        || !Number.isFinite(route.duration) || route.duration < 0
        || routeCoordinates.some((coordinate) => !Array.isArray(coordinate)
          || coordinate.length !== 2
          || !Number.isFinite(coordinate[0])
          || !Number.isFinite(coordinate[1])
          || Math.abs(coordinate[0]) > 180
          || Math.abs(coordinate[1]) > 90)) {
        throw new ApiError(502, "Configured routing service returned an invalid route", "INVALID_ROUTING_RESPONSE");
      }
      const distanceKm = Math.round((route.distance / 1000) * 10) / 10;
      options.push({
        optionId: `osrm-${index + 1}`,
        label: index === 0 ? "Fastest road route" : `Alternative road route ${index}`,
        kind: "ALTERNATIVE",
        source: "OSRM",
        distanceKm,
        travelTimeHours: Math.round((route.duration / 3600) * 10) / 10,
        estimatedCost: env.ROUTE_COST_PER_KM
          ? Math.round(distanceKm * env.ROUTE_COST_PER_KM * 100) / 100
          : null,
        geometry: routeCoordinates.map(([longitude, latitude]) => [latitude, longitude]),
        navigable: true
      });
    });
  } else {
    const reference = localReferenceOption(origin, destination);
    if (reference) options.push(reference);
  }

  const currentRoute = options.find((option) => option.kind === "CURRENT");
  if (currentRoute) {
    for (const option of options.filter((item) => item.kind === "ALTERNATIVE")) {
      option.deltaFromCurrent = {
        distanceKm: Math.round((option.distanceKm - currentRoute.distanceKm) * 10) / 10,
        travelTimeHours: currentRoute.travelTimeHours === null
          ? null
          : Math.round((option.travelTimeHours - currentRoute.travelTimeHours) * 10) / 10,
        estimatedCost: currentRoute.estimatedCost === null || option.estimatedCost === null
          ? null
          : Math.round((option.estimatedCost - currentRoute.estimatedCost) * 100) / 100
      };
    }
  }

  const recommended = chooseRecommendedRoute(options, objective);
  const vehicle = {
    assignedVehicle: shipment.assignedVehicle || null,
    assignedDriver: shipment.assignedDriver?.fullName || null,
    capacityValidated: false,
    note: "The current data model has no vehicle capacity or fleet-availability records; no vehicle reassignment is proposed."
  };
  return {
    shipmentId: shipment._id,
    trackingId: shipment.trackingId,
    objective,
    routeSource,
    options,
    recommendedOptionId: recommended?.optionId || null,
    recommendationBasis: recommended
      ? objective === "LOWEST_COST" && !env.ROUTE_COST_PER_KM
        ? "Distance is used because no configured per-kilometer cost rate is available."
        : objective === "BALANCED" && !env.ROUTE_COST_PER_KM
          ? "Balanced time and distance score; a configured cost rate is unavailable."
          : `${objective.toLowerCase().replaceAll("_", " ")} objective using ${routeSource} route data.`
      : "A routable alternative is unavailable. Configure a private OSRM service to compare road routes.",
    vehicle,
    costMethod: env.ROUTE_COST_PER_KM
      ? `Estimated distance × configured rate (${env.ROUTE_COST_PER_KM} per km).`
      : "Unavailable: no transport cost rate is configured.",
    proposalOnly: true,
    disclaimer: routeSource === "OSRM"
      ? "OSRM road routes are proposals only; the shipment route and ETA have not been changed."
      : "The straight-line reference is not a road route. The saved shipment route is unchanged."
  };
}
