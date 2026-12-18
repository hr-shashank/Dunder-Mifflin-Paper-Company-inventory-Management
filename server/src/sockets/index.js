import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { env } from "../config/env.js";
import User from "../models/User.js";
import Shipment from "../models/Shipment.js";
import { canAccessShipment } from "../services/permissions.js";

const operationsRoles = new Set(["ADMIN", "LOGISTICS_MANAGER", "WAREHOUSE_MANAGER"]);

export function configureSockets(io) {
  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token;
      if (!token) return next(new Error("Authentication required"));
      const payload = jwt.verify(token, env.JWT_SECRET);
      const user = await User.findById(payload.sub);
      if (!user || !user.isActive) return next(new Error("Account unavailable"));
      socket.data.user = user;
      next();
    } catch {
      next(new Error("Invalid or expired session"));
    }
  });

  io.on("connection", (socket) => {
    const user = socket.data.user;
    socket.join(`user:${user._id}`);
    if (user.role === "ADMIN") socket.join("admin");
    if (operationsRoles.has(user.role)) socket.join("operations");
    if (user.role === "CUSTOMER" && user.customerId) socket.join(`customer:${user.customerId}`);

    socket.on("shipment:subscribe", async (shipmentId, acknowledge = () => {}) => {
      try {
        if (!mongoose.isValidObjectId(shipmentId)) return acknowledge({ success: false, error: "Invalid shipment" });
        const shipment = await Shipment.findById(shipmentId);
        if (!shipment || !canAccessShipment(user, shipment)) {
          return acknowledge({ success: false, error: "Shipment not found" });
        }
        socket.join(`shipment:${shipment._id}`);
        acknowledge({ success: true });
      } catch {
        acknowledge({ success: false, error: "Could not subscribe to shipment updates" });
      }
    });

    socket.on("shipment:unsubscribe", (shipmentId) => {
      if (mongoose.isValidObjectId(shipmentId)) socket.leave(`shipment:${shipmentId}`);
    });
  });
}
