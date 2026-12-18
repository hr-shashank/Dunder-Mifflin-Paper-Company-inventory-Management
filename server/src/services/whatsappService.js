import whatsappWeb from "whatsapp-web.js";
import qrcodeTerminal from "qrcode-terminal";
import QRCode from "qrcode";
import User from "../models/User.js";
import WhatsAppLog from "../models/WhatsAppLog.js";
import { env } from "../config/env.js";
import { ApiError } from "../utils/ApiError.js";
import { answerOscarQuestion } from "./oscarAssistantService.js";
import {
  buildWhatsAppReply,
  getWhatsAppMenuInput,
  isWhatsAppGreeting,
  matchesConfiguredWhatsAppAddress
} from "./whatsappConversationService.js";

const { Client, LocalAuth } = whatsappWeb;
const state = {
  connectionState: "DISCONNECTED",
  qrDataUrl: null,
  connectedAs: null,
  error: null
};
const inFlightAlertKeys = new Set();
let activeClient = null;
let socketServer = null;
let hasWelcomedMichael = false;

function normalizedPhone(value) {
  return String(value || "").replace(/\D/g, "");
}

function recipientJid() {
  if (!env.MICHAEL_SCOTT_WHATSAPP) {
    throw new ApiError(503, "The WhatsApp recipient is not configured", "WHATSAPP_NOT_CONFIGURED");
  }
  return `${env.MICHAEL_SCOTT_WHATSAPP}@c.us`;
}

async function isAuthorizedIncoming(incoming) {
  if (String(incoming.from || "").endsWith("@g.us")) return false;

  const addresses = [incoming.from, incoming.id?.remote, incoming.author].filter(Boolean);
  if (matchesConfiguredWhatsAppAddress(addresses, env.MICHAEL_SCOTT_WHATSAPP)) return true;

  const lidAddress = addresses.find((address) => String(address).endsWith("@lid"));
  if (!lidAddress || !activeClient?.getContactLidAndPhone) return false;

  try {
    const resolvedContacts = await activeClient.getContactLidAndPhone([lidAddress]);
    if (matchesConfiguredWhatsAppAddress(
      resolvedContacts.map(({ pn }) => pn),
      env.MICHAEL_SCOTT_WHATSAPP
    )) {
      return true;
    }

    const contact = await incoming.getContact();
    return normalizedPhone(contact.number) === normalizedPhone(env.MICHAEL_SCOTT_WHATSAPP);
  } catch (error) {
    console.error("Could not resolve incoming WhatsApp sender identity:", error.name);
    return false;
  }
}

function emitStatus(eventName = "whatsapp:status") {
  socketServer?.to("admin").emit(eventName, getWhatsAppStatus());
}

function logForClient(log) {
  return log.toObject ? log.toObject() : log;
}

async function saveLog(values) {
  const log = await WhatsAppLog.create(values);
  socketServer?.to("admin").emit("whatsapp:message", logForClient(log));
  return log;
}

function formatOscarReply(result) {
  const parts = [result.reply];
  if (result.items?.length) {
    parts.push(...result.items.slice(0, 5).map((item) => (
      `${item.productName} at ${item.warehouse}: ${item.status}, ${item.daysUntilStockout} days cover; suggested order ${item.recommendedOrderQuantity} ${item.unit}.`
    )));
  }
  if (result.supplierScorecards?.length) {
    parts.push(...result.supplierScorecards.slice(0, 3).map((supplier) => (
      `${supplier.name}: ${supplier.reliabilityScore == null ? "unrated" : `${supplier.reliabilityScore}% on time`}, ${supplier.onTimeSampleCount} dated deliveries.`
    )));
  }
  if (result.routeRecommendation) {
    const option = result.routeRecommendation.recommendedOption;
    if (option) parts.push(`Preview: ${option.label}, ${option.distanceKm} km. ${result.routeRecommendation.disclaimer}`);
    else parts.push(result.routeRecommendation.disclaimer);
  }
  if (result.recoveryPlan) {
    parts.push("Oscar can prepare a recovery plan, but only an administrator can approve or execute it in the web app.");
  }
  const text = parts.join("\n");
  return text.length <= 3900 ? text : `${text.slice(0, 3890)}…`;
}

async function handleIncomingMessage(incoming) {
  if (incoming.fromMe) return;
  if (!await isAuthorizedIncoming(incoming)) {
    console.warn("Ignored an incoming WhatsApp message from a non-allowlisted sender.");
    return;
  }
  const body = String(incoming.body || "").trim();
  if (!body) return;

  const whatsappMessageId = incoming.id?._serialized;
  if (whatsappMessageId && await WhatsAppLog.exists({ whatsappMessageId })) return;

  try {
    await saveLog({
      direction: "INBOUND",
      phoneNumber: env.MICHAEL_SCOTT_WHATSAPP,
      message: body.slice(0, 4096),
      status: "RECEIVED",
      whatsappMessageId
    });
  } catch (error) {
    if (error?.code === 11000) return;
    throw error;
  }

  try {
    const admin = await User.findOne({ role: "ADMIN", isActive: true }).select("_id role").lean();
    if (!admin) throw new Error("No active administrator account is available for Oscar.");
    const menuInput = getWhatsAppMenuInput(body);
    const answer = isWhatsAppGreeting(body)
      ? null
      : menuInput?.kind === "INVALID"
        ? { reply: "Please reply with a number from 0 to 7, or ask your question in plain language." }
        : menuInput?.kind === "QUESTION"
          ? await answerOscarQuestion(menuInput.question, admin, socketServer)
      : body.length > 500
        ? { reply: "Please keep messages to 500 characters or fewer so I can process them safely." }
        : await answerOscarQuestion(body, admin, socketServer);
    const reply = buildWhatsAppReply(
      body,
      answer ? formatOscarReply(answer) : "",
      !hasWelcomedMichael
    );
    await sendMessageToMichael(reply);
    hasWelcomedMichael = true;
  } catch (error) {
    console.error("Oscar could not process an incoming WhatsApp message:", error);
    try {
      await sendMessageToMichael("I couldn’t process that request just now. Please try again or use Oscar in the web app.");
    } catch (sendError) {
      console.error("Oscar could not send the WhatsApp error reply:", sendError);
    }
  }
}

export function getWhatsAppStatus() {
  return {
    ...state,
    oscarNumber: env.OSCAR_WHATSAPP_NUMBER || null,
    michaelNumber: env.MICHAEL_SCOTT_WHATSAPP || null
  };
}

export function isWhatsAppConfigured() {
  return Boolean(env.OSCAR_WHATSAPP_NUMBER && env.MICHAEL_SCOTT_WHATSAPP);
}

export function startWhatsAppClient(io) {
  socketServer = io;
  if (activeClient) return () => stopWhatsAppClient();
  if (!isWhatsAppConfigured()) {
    state.connectionState = "DISCONNECTED";
    state.error = "Configure both WhatsApp numbers in the local environment to enable Oscar WhatsApp.";
    console.info(state.error);
    emitStatus();
    return () => {};
  }

  state.connectionState = "INITIALIZING";
  state.qrDataUrl = null;
  state.connectedAs = null;
  state.error = null;
  hasWelcomedMichael = false;
  emitStatus();

  activeClient = new Client({
    authStrategy: new LocalAuth({ dataPath: "./.wwebjs_auth" }),
    puppeteer: { args: ["--no-sandbox", "--disable-setuid-sandbox"] }
  });
  const client = activeClient;

  client.on("qr", (qr) => {
    qrcodeTerminal.generate(qr, { small: true });
    QRCode.toDataURL(qr)
      .then((qrDataUrl) => {
        state.connectionState = "QR_READY";
        state.qrDataUrl = qrDataUrl;
        state.error = null;
        emitStatus("whatsapp:qr");
      })
      .catch((error) => {
        state.connectionState = "DISCONNECTED";
        state.error = "Could not render the WhatsApp QR code.";
        console.error("WhatsApp QR rendering failed:", error);
        emitStatus();
      });
  });

  client.on("ready", () => {
    const actualNumber = normalizedPhone(client.info?.wid?.user);
    if (actualNumber !== normalizedPhone(env.OSCAR_WHATSAPP_NUMBER)) {
      state.connectionState = "DISCONNECTED";
      state.qrDataUrl = null;
      state.connectedAs = null;
      state.error = "The scanned WhatsApp account does not match the configured Oscar sender.";
      console.error(state.error);
      emitStatus();
      client.logout().catch((error) => console.error("Could not log out the mismatched WhatsApp account:", error));
      return;
    }
    state.connectionState = "CONNECTED";
    state.qrDataUrl = null;
    state.connectedAs = actualNumber;
    state.error = null;
    console.info("Oscar WhatsApp sender account verified.");
    emitStatus();
  });

  client.on("auth_failure", (message) => {
    state.connectionState = "DISCONNECTED";
    state.qrDataUrl = null;
    state.connectedAs = null;
    state.error = "WhatsApp authentication failed; restart the server and scan a new QR code.";
    console.error("WhatsApp authentication failed:", message);
    emitStatus();
  });

  client.on("disconnected", (reason) => {
    state.connectionState = "DISCONNECTED";
    state.qrDataUrl = null;
    state.connectedAs = null;
    state.error = "WhatsApp disconnected; restart the server to reconnect.";
    console.error("WhatsApp disconnected:", reason);
    emitStatus();
  });

  client.on("message", (message) => {
    void handleIncomingMessage(message).catch((error) => {
      console.error("Incoming WhatsApp message handling failed:", error);
    });
  });

  client.initialize().catch((error) => {
    state.connectionState = "DISCONNECTED";
    state.error = "WhatsApp could not initialize; the REST API remains available.";
    console.error("WhatsApp client initialization failed:", error);
    emitStatus();
  });

  return () => stopWhatsAppClient();
}

export async function sendMessageToMichael(message, alertKey = null) {
  const body = String(message || "").trim();
  if (!body) throw new ApiError(400, "Message cannot be empty", "WHATSAPP_MESSAGE_EMPTY");
  if (body.length > 4096) throw new ApiError(400, "Message exceeds the WhatsApp size limit", "WHATSAPP_MESSAGE_TOO_LONG");
  if (state.connectionState !== "CONNECTED" || !activeClient) {
    throw new ApiError(503, "Oscar WhatsApp is not connected", "WHATSAPP_NOT_CONNECTED");
  }
  const to = recipientJid();
  const key = alertKey ? String(alertKey).slice(0, 200) : null;
  if (key && inFlightAlertKeys.has(key)) return { deduplicated: true };

  if (key) inFlightAlertKeys.add(key);
  try {
    if (key) {
      const dailyBriefing = key.startsWith("daily-briefing:");
      const cooldown = dailyBriefing ? 24 * 60 * 60 * 1000 : env.WHATSAPP_ALERT_COOLDOWN_MS;
      const recent = await WhatsAppLog.exists({
        direction: "OUTBOUND",
        alertKey: key,
        status: "SENT",
        createdAt: { $gte: new Date(Date.now() - cooldown) }
      });
      if (recent) return { deduplicated: true };
    }

    let sent;
    try {
      sent = await activeClient.sendMessage(to, body);
    } catch (error) {
      await saveLog({
        direction: "OUTBOUND",
        phoneNumber: env.MICHAEL_SCOTT_WHATSAPP,
        message: body,
        status: "FAILED",
        alertKey: key,
        error: String(error.message || error).slice(0, 500)
      }).catch((logError) => console.error("Could not persist failed WhatsApp delivery:", logError));
      console.error("WhatsApp message delivery failed:", error);
      throw new ApiError(502, "WhatsApp could not deliver the message", "WHATSAPP_SEND_FAILED");
    }
    let log;
    try {
      log = await saveLog({
        direction: "OUTBOUND",
        phoneNumber: env.MICHAEL_SCOTT_WHATSAPP,
        message: body,
        status: "SENT",
        alertKey: key,
        whatsappMessageId: sent.id?._serialized
      });
    } catch (error) {
      console.error("WhatsApp delivered a message but could not persist its log:", error);
      throw new ApiError(500, "WhatsApp delivered the message, but its audit log could not be saved", "WHATSAPP_LOG_FAILED");
    }
    return { deduplicated: false, log };
  } finally {
    if (key) inFlightAlertKeys.delete(key);
  }
}

export async function getRecentWhatsAppLogs(limit = 20) {
  return WhatsAppLog.find().sort({ createdAt: -1 }).limit(limit).lean();
}

export async function stopWhatsAppClient() {
  const client = activeClient;
  activeClient = null;
  try {
    if (client) await client.destroy();
  } finally {
    state.connectionState = "DISCONNECTED";
    state.qrDataUrl = null;
    state.connectedAs = null;
    emitStatus();
  }
}
