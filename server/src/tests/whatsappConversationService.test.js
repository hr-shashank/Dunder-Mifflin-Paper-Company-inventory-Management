import test from "node:test";
import assert from "node:assert/strict";
import {
  buildWhatsAppReply,
  getWhatsAppMenuInput,
  isWhatsAppGreeting,
  matchesConfiguredWhatsAppAddress,
  WHATSAPP_WELCOME_MESSAGE
} from "../services/whatsappConversationService.js";

test("greetings and help requests receive Oscar's operations menu", () => {
  assert.equal(isWhatsAppGreeting("Hi!"), true);
  assert.equal(isWhatsAppGreeting("help"), true);
  assert.equal(isWhatsAppGreeting("0"), true);
  assert.equal(isWhatsAppGreeting("What is the shipment status?"), false);
  assert.equal(buildWhatsAppReply("Hi", "", true), WHATSAPP_WELCOME_MESSAGE);
});

test("numbered WhatsApp menu choices route to each Oscar workflow", () => {
  assert.deepEqual(getWhatsAppMenuInput("1"), { kind: "QUESTION", question: "status" });
  assert.match(getWhatsAppMenuInput("2").question, /highest-risk/);
  assert.match(getWhatsAppMenuInput("3").question, /restocking/);
  assert.match(getWhatsAppMenuInput("4").question, /suppliers/);
  assert.match(getWhatsAppMenuInput("5").question, /fastest route/);
  assert.match(getWhatsAppMenuInput("6").question, /cheapest route/);
  assert.match(getWhatsAppMenuInput("7").question, /recovery options/);
  assert.deepEqual(getWhatsAppMenuInput("0"), { kind: "HELP" });
  assert.deepEqual(getWhatsAppMenuInput("8"), { kind: "INVALID" });
  assert.match(getWhatsAppMenuInput("suppliers").question, /suppliers/);
});

test("the first operational question gets the welcome and its answer", () => {
  const reply = buildWhatsAppReply("status", "There are 3 active shipments.", true);

  assert.ok(reply.startsWith(WHATSAPP_WELCOME_MESSAGE));
  assert.ok(reply.endsWith("There are 3 active shipments."));
});

test("later questions get only their requested answer and replies stay within WhatsApp's limit", () => {
  assert.equal(buildWhatsAppReply("status", "There are 3 active shipments.", false), "There are 3 active shipments.");
  assert.equal(buildWhatsAppReply("status", "x".repeat(5000), false).length, 4096);
});

test("sender allowlist matches phone JIDs and rejects other contacts or unresolved LIDs", () => {
  assert.equal(matchesConfiguredWhatsAppAddress(["1234567890@c.us"], "1234567890"), true);
  assert.equal(matchesConfiguredWhatsAppAddress(["0987654321@c.us"], "1234567890"), false);
  assert.equal(matchesConfiguredWhatsAppAddress(["opaque-id@lid"], "1234567890"), false);
});
