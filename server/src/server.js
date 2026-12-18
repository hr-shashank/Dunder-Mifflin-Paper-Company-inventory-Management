import http from "node:http";
import mongoose from "mongoose";
import { Server as SocketServer } from "socket.io";
import app from "./app.js";
import { env } from "./config/env.js";
import { configureSockets } from "./sockets/index.js";
import { startMonitoring } from "./services/monitoringService.js";
import { startWhatsAppClient, stopWhatsAppClient } from "./services/whatsappService.js";
import { startWhatsAppAutomation } from "./services/whatsappAutomationService.js";

const httpServer = http.createServer(app);
const io = new SocketServer(httpServer, {
  cors: { origin: env.CLIENT_URL, credentials: true }
});

app.set("io", io);
configureSockets(io);

await mongoose.connect(env.MONGODB_URI);
console.info("Connected to MongoDB");
const topologyType = mongoose.connection.client.topology?.description?.type;
if (!["ReplicaSetWithPrimary", "Sharded"].includes(topologyType)) {
  await mongoose.disconnect();
  throw new Error("MongoDB must run as a replica set or sharded cluster to support atomic shipment-event writes");
}

const stopMonitoring = startMonitoring(io);
startWhatsAppClient(io);
const stopWhatsAppAutomation = startWhatsAppAutomation();
httpServer.listen(env.PORT, () => {
  console.info(`Shipment tracker API listening on port ${env.PORT}`);
});

async function shutdown(signal) {
  console.info(`${signal} received; shutting down`);
  stopMonitoring();
  stopWhatsAppAutomation();
  try {
    await stopWhatsAppClient();
  } catch (error) {
    console.error("WhatsApp client shutdown failed:", error);
  }
  io.close();
  await new Promise((resolve) => httpServer.close(resolve));
  await mongoose.disconnect();
  process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
