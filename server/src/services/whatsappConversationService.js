export const WHATSAPP_WELCOME_MESSAGE = [
  "Hi Michael! Welcome to Dunder Mifflin Operations. I'm Oscar, your operations assistant.",
  "",
  "Ask me about:",
  "1. Shipment status",
  "2. Shipment risk",
  "3. Inventory and reorder recommendations",
  "4. Supplier performance",
  "5. Fastest route preview",
  "6. Lowest-cost route preview",
  "7. Recovery options (isolated demo)",
  "",
  "Reply with a number from 1 to 7, or ask a question in plain language. Send 0 or HELP to see this menu again. Critical alerts and the daily briefing are also enabled."
].join("\n");

const menuQuestions = new Map([
  ["1", "status"],
  ["2", "Show the highest-risk shipments"],
  ["3", "Which items need restocking?"],
  ["4", "Which suppliers have the best on-time reliability?"],
  ["5", "Find the fastest route for the most urgent active shipment"],
  ["6", "Suggest the cheapest route for the most urgent active shipment"],
  ["7", "Investigate the missing shipment and compare recovery options"]
]);

export function getWhatsAppMenuInput(message) {
  const input = String(message || "").trim().toLowerCase();
  if (input === "0") return { kind: "HELP" };

  const question = menuQuestions.get(input);
  if (question) return { kind: "QUESTION", question };
  if (/^\d+$/.test(input)) return { kind: "INVALID" };

  if (input === "supplier" || input === "suppliers") {
    return { kind: "QUESTION", question: "Which suppliers have the best on-time reliability?" };
  }
  return null;
}

export function isWhatsAppGreeting(message) {
  return /^(?:0|hi|hello|hey|good morning|good afternoon|good evening|help|menu|start)[\s!,.?]*$/i
    .test(String(message || "").trim());
}

export function matchesConfiguredWhatsAppAddress(addresses, phoneNumber) {
  const expectedPhone = String(phoneNumber || "").replace(/\D/g, "");
  if (!expectedPhone) return false;

  return addresses.some((address) => {
    const [user, server] = String(address || "").split("@");
    return server === "c.us" && user.replace(/\D/g, "") === expectedPhone;
  });
}

export function buildWhatsAppReply(message, answer, includeWelcome) {
  if (isWhatsAppGreeting(message)) return WHATSAPP_WELCOME_MESSAGE;

  const response = String(answer || "").trim();
  const fullMessage = includeWelcome && response
    ? `${WHATSAPP_WELCOME_MESSAGE}\n\n${response}`
    : response || WHATSAPP_WELCOME_MESSAGE;
  return fullMessage.length <= 4096 ? fullMessage : `${fullMessage.slice(0, 4095)}…`;
}
