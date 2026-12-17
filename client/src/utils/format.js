export const statusLabels = {
  CREATED: "Created",
  PICKED_UP: "Picked up",
  IN_TRANSIT: "In transit",
  OUT_FOR_DELIVERY: "Out for delivery",
  DELIVERED: "Delivered"
};

export function formatDate(value, options = {}) {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-US", {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    ...options
  }).format(date);
}

export function formatStatus(status) {
  return statusLabels[status] || String(status || "Unknown").replaceAll("_", " ");
}

export function coordinates(point) {
  if (!point?.coordinates || point.coordinates.length !== 2) return null;
  const [longitude, latitude] = point.coordinates;
  return Number.isFinite(latitude) && Number.isFinite(longitude) ? [latitude, longitude] : null;
}
