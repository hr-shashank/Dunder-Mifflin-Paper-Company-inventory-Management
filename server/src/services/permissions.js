import { ApiError } from "../utils/ApiError.js";

const companyRoles = new Set(["ADMIN", "LOGISTICS_MANAGER"]);

export function canAccessShipment(user, shipment) {
  if (companyRoles.has(user.role) || user.role === "WAREHOUSE_MANAGER") return true;
  if (user.role === "DRIVER") return String(shipment.assignedDriver || "") === String(user._id);
  if (user.role === "CUSTOMER") return String(shipment.customerId) === String(user.customerId || "");
  return false;
}

export function assertShipmentAccess(user, shipment) {
  if (!canAccessShipment(user, shipment)) {
    throw new ApiError(404, "Shipment not found", "SHIPMENT_NOT_FOUND");
  }
}

export function shipmentQueryForUser(user) {
  if (companyRoles.has(user.role) || user.role === "WAREHOUSE_MANAGER") return {};
  if (user.role === "DRIVER") return { assignedDriver: user._id };
  if (user.role === "CUSTOMER" && user.customerId) return { customerId: user.customerId };
  return { _id: null };
}
