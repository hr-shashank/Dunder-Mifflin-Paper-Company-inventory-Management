import express from "express";
import cors from "cors";
import helmet from "helmet";
import { rateLimit } from "express-rate-limit";
import authRoutes from "./routes/auth.js";
import shipmentRoutes from "./routes/shipments.js";
import trackingRoutes from "./routes/tracking.js";
import operationsRoutes from "./routes/operations.js";
import simulationRoutes from "./routes/simulation.js";
import riskRoutes from "./routes/riskRoutes.js";
import digitalTwinRoutes from "./routes/digitalTwinRoutes.js";
import recoveryRoutes from "./routes/recoveryRoutes.js";
import routeOptimizationRoutes from "./routes/routeOptimizationRoutes.js";
import whatsappRoutes from "./routes/whatsapp.js";
import userRoutes from "./routes/users.js";
import assistantRoutes from "./routes/assistant.js";
import { errorHandler, notFoundHandler } from "./middleware/errorHandler.js";

const app = express();

app.disable("x-powered-by");
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL || "http://localhost:5173", credentials: true }));
app.use(express.json({ limit: "1mb" }));

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 30,
  standardHeaders: "draft-7",
  legacyHeaders: false
});

app.get("/health", (_req, res) => {
  res.json({ success: true, data: { status: "ok", service: "shipment-tracker" } });
});
app.use("/api/v1/auth", authLimiter, authRoutes);
app.use("/api/v1/shipments", shipmentRoutes);
app.use("/api/v1/tracking", trackingRoutes);
app.use("/api/v1", operationsRoutes);
app.use("/api/v1/simulation", simulationRoutes);
app.use("/api/v1/risk", riskRoutes);
app.use("/api/v1/digital-twin", digitalTwinRoutes);
app.use("/api/v1/recovery", recoveryRoutes);
app.use("/api/v1/routes", routeOptimizationRoutes);
app.use("/api/v1/whatsapp", whatsappRoutes);
app.use("/api/v1/users", userRoutes);
app.use("/api/v1/assistant", assistantRoutes);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
