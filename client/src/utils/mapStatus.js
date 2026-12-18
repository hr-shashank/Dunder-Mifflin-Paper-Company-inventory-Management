const routeColors = {
  "in-progress": "#3978e8",
  delivered: "#2c9b6b",
  delayed: "#e5a323",
  stale: "#d34a4a"
};

export function getShipmentMapState(shipment, now = Date.now()) {
  if (shipment.currentStatus === "DELIVERED") return { state: "delivered", color: routeColors.delivered };
  if (shipment.trackingHealth === "STALE") return { state: "stale", color: routeColors.stale };
  if (new Date(shipment.expectedDeliveryAt).getTime() < now) return { state: "delayed", color: routeColors.delayed };
  return { state: "in-progress", color: routeColors["in-progress"] };
}
